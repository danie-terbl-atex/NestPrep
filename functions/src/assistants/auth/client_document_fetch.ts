import { FetchRefused, guardedFetch } from '../../shared/guarded_fetch';

/**
 * Fetches a client's metadata document (assistants ADR-0002) — a URL that
 * anybody on the internet can name as their `client_id`, fetched from inside
 * Google's network. So the address is checked as the socket connects, not
 * before: a host that resolves somewhere public for the check and somewhere
 * private for the connection (DNS rebinding) is caught, because there is only
 * one resolution and it is the one checked. A host that is an IP address is
 * refused outright — a client id names a domain, and Node connects to a
 * literal without any lookup to check — except loopback under the emulator
 * escape. No redirect is followed, the body stops at 5 KB, and the whole
 * fetch at 3 seconds (`guardedFetch`, with no redirect allowed).
 */
export type ClientDocumentFetch = (url: URL) => Promise<string>;

export const CLIENT_DOCUMENT_MAX_BYTES = 5 * 1024;
export const CLIENT_DOCUMENT_TIMEOUT_MS = 3_000;

export class ClientDocumentUnavailable extends Error {
  constructor(readonly reason: string) {
    super(`client document unavailable: ${reason}`);
    this.name = 'ClientDocumentUnavailable';
  }
}

export interface ClientDocumentFetchOptions {
  /** Plain http and loopback addresses, for the emulator suite's local server only. */
  readonly allowLocal: boolean;
  readonly timeoutMs?: number;
}

export function clientDocumentFetch(options: ClientDocumentFetchOptions): ClientDocumentFetch {
  const fetch = guardedFetch({
    allowLocal: options.allowLocal,
    maxBytes: CLIENT_DOCUMENT_MAX_BYTES,
    timeoutMs: options.timeoutMs ?? CLIENT_DOCUMENT_TIMEOUT_MS,
    accept: 'application/json',
    maxRedirects: 0,
  });
  return async (url) => {
    try {
      return (await fetch(url)).bytes.toString('utf8');
    } catch (error) {
      throw new ClientDocumentUnavailable(error instanceof FetchRefused ? error.reason : 'read');
    }
  };
}
