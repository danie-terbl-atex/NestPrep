import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import { get as httpGet, type IncomingMessage } from 'node:http';
import { get as httpsGet } from 'node:https';
import { isIP, type LookupFunction } from 'node:net';

import { isLoopbackAddress, isPrivateAddress } from '../calendar_sync/link_guard';

/**
 * Fetches a URL somebody outside NestPrep named, from inside Google's network
 * (assistants ADR-0002, ADR-0007). The address is checked as the socket
 * connects, not before: a host that resolves somewhere public for a check and
 * somewhere private for the connection (DNS rebinding) is caught, because
 * there is only one resolution and it is the one checked. A host that is an
 * IP address is refused outright — Node connects to a literal without any
 * lookup to check — except loopback under the emulator escape. Every redirect
 * hop, up to `maxRedirects`, is checked again from the start; the body stops
 * at `maxBytes` and the whole fetch, every hop together, at `timeoutMs`.
 */
export type GuardedFetch = (url: URL) => Promise<FetchedBody>;

export interface FetchedBody {
  readonly bytes: Buffer;
  readonly contentType: string | null;
}

export interface GuardedFetchOptions {
  /** Plain http and loopback addresses, for an emulator suite's local server only. */
  readonly allowLocal: boolean;
  readonly maxBytes: number;
  readonly timeoutMs: number;
  readonly accept: string;
  readonly maxRedirects: number;
  /** A further test of every URL fetched, the first and each redirect's. */
  readonly allowUrl?: (url: URL) => boolean;
}

/** Why a fetch gave nothing: `scheme`, `address`, `url`, `status 404`, `too large`, `timeout`… */
export class FetchRefused extends Error {
  constructor(readonly reason: string) {
    super(`fetch refused: ${reason}`);
    this.name = 'FetchRefused';
  }
}

const REDIRECTS = new Set([301, 302, 303, 307, 308]);

export function guardedFetch(options: GuardedFetchOptions): GuardedFetch {
  const permitted = (address: string): boolean =>
    !isPrivateAddress(address) || (options.allowLocal && isLoopbackAddress(address));

  return (first) =>
    new Promise((resolve, reject) => {
      let settled = false;
      let current: ReturnType<typeof httpGet> | null = null;
      const fail = (reason: string): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        current?.destroy();
        reject(new FetchRefused(reason));
      };
      const succeed = (body: FetchedBody): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(body);
      };
      const timer = setTimeout(() => {
        fail('timeout');
      }, options.timeoutMs);

      const hop = (url: URL, redirectsLeft: number): void => {
        const refusal = refusalOf(url, options);
        if (refusal !== null) {
          fail(refusal);
          return;
        }
        const request = (url.protocol === 'https:' ? httpsGet : httpGet)(
          url,
          { lookup: checkedLookup(permitted), headers: { Accept: options.accept } },
          (response) => {
            const status = response.statusCode ?? 0;
            const location = response.headers.location;
            if (REDIRECTS.has(status) && redirectsLeft > 0 && location !== undefined) {
              response.resume();
              if (!URL.canParse(location, url.href)) {
                fail('redirect');
                return;
              }
              hop(new URL(location, url), redirectsLeft - 1);
              return;
            }
            readCapped(response, options.maxBytes).then(succeed, (error: unknown) => {
              fail(error instanceof FetchRefused ? error.reason : 'read');
            });
          },
        );
        current = request;
        request.on('error', (error) => {
          if (current === request)
            fail(error instanceof FetchRefused ? error.reason : 'unreachable');
        });
      };
      hop(first, options.maxRedirects);
    });
}

function refusalOf(url: URL, options: GuardedFetchOptions): string | null {
  const secure = url.protocol === 'https:';
  if (!secure && !(options.allowLocal && url.protocol === 'http:')) return 'scheme';
  const literal = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(literal) !== 0 && !(options.allowLocal && isLoopbackAddress(literal))) return 'address';
  if (options.allowUrl !== undefined && !options.allowUrl(url)) return 'url';
  return null;
}

function readCapped(response: IncomingMessage, maxBytes: number): Promise<FetchedBody> {
  return new Promise((resolve, reject) => {
    if (response.statusCode !== 200) {
      response.resume();
      reject(new FetchRefused(`status ${String(response.statusCode)}`));
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    response.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBytes) {
        response.destroy();
        reject(new FetchRefused('too large'));
        return;
      }
      chunks.push(chunk);
    });
    response.on('end', () => {
      resolve({
        bytes: Buffer.concat(chunks),
        contentType: response.headers['content-type'] ?? null,
      });
    });
    response.on('error', () => {
      reject(new FetchRefused('read'));
    });
  });
}

/**
 * A `lookup` for the socket that resolves every address and refuses the
 * connection unless all of them are permitted — answering in whichever shape
 * the caller asked for, since Node's happy-eyeballs connect asks for all.
 */
function checkedLookup(permitted: (address: string) => boolean): LookupFunction {
  return (hostname, options, callback) => {
    dnsLookup(hostname, { all: true, verbatim: true }, (error, addresses: LookupAddress[]) => {
      if (error !== null) {
        callback(error, '', 0);
        return;
      }
      const first = addresses[0];
      if (first === undefined || !addresses.every((entry) => permitted(entry.address))) {
        callback(new FetchRefused('address'), '', 0);
        return;
      }
      if (options.all === true) {
        callback(null, addresses);
        return;
      }
      callback(null, first.address, first.family);
    });
  };
}
