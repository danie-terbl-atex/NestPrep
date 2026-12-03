import { type Server, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { FetchRefused, guardedFetch, type FetchedBody } from '../../src/shared/guarded_fetch';

/**
 * The SSRF-safe fetch generalised from the client-document one (assistants
 * ADR-0002, ADR-0007), against a real socket on this machine: redirects are
 * followed only as far as allowed and each hop is judged again from the
 * start — address, scheme and the caller's own URL test — and the cap and
 * the deadline hold across every hop.
 */

let server: Server;
let base = '';

beforeAll(async () => {
  server = createServer((req, res) => {
    const url = req.url ?? '';
    if (url === '/image.jpg') {
      res.setHeader('Content-Type', 'image/jpeg');
      res.end(Buffer.from([0xff, 0xd8, 0xff, 0xe0]));
    } else if (url.startsWith('/hop/')) {
      const left = Number(url.slice('/hop/'.length));
      res
        .writeHead(left === 0 ? 301 : 302, {
          Location: left === 0 ? '/image.jpg' : `/hop/${String(left - 1)}`,
        })
        .end();
    } else if (url === '/to-metadata') {
      res.writeHead(307, { Location: 'http://169.254.169.254/latest/meta-data' }).end();
    } else if (url === '/to-elsewhere') {
      res.writeHead(302, { Location: '/elsewhere' }).end();
    } else if (url === '/large') {
      res.end(Buffer.alloc(2048));
    } else if (url === '/slow-hop') {
      setTimeout(() => res.writeHead(302, { Location: '/slow-hop-2' }).end(), 120);
    } else if (url === '/slow-hop-2') {
      setTimeout(() => res.end('late'), 120);
    } else {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => {
    server.close(() => {
      resolve();
    });
  });
});

async function outcome(promise: Promise<FetchedBody>): Promise<string> {
  try {
    const body = await promise;
    return `fetched ${String(body.bytes.length)} ${body.contentType ?? ''}`;
  } catch (error) {
    if (error instanceof FetchRefused) return error.reason;
    throw error;
  }
}

const options = {
  allowLocal: true,
  maxBytes: 1024,
  timeoutMs: 1000,
  accept: 'image/*',
  maxRedirects: 3,
};

describe('a guarded fetch', () => {
  it('reads a body with its content type', async () => {
    expect(await outcome(guardedFetch(options)(new URL(`${base}/image.jpg`)))).toBe(
      'fetched 4 image/jpeg',
    );
  });

  it('follows up to its redirects, and answers the next one as it came', async () => {
    const fetch = guardedFetch(options);
    expect(await outcome(fetch(new URL(`${base}/hop/2`)))).toBe('fetched 4 image/jpeg');
    expect(await outcome(fetch(new URL(`${base}/hop/3`)))).toBe('status 301');
    expect(
      await outcome(guardedFetch({ ...options, maxRedirects: 0 })(new URL(`${base}/hop/0`))),
    ).toBe('status 301');
  });

  it('judges every hop again: a private address, a private name, the caller’s own test', async () => {
    const fetch = guardedFetch(options);
    expect(await outcome(fetch(new URL(`${base}/to-metadata`)))).toBe('address');
    expect(
      await outcome(
        guardedFetch({ ...options, allowLocal: false })(new URL('https://localhost:1/x')),
      ),
    ).toBe('address');
    const picky = guardedFetch({ ...options, allowUrl: (url) => url.pathname !== '/elsewhere' });
    expect(await outcome(picky(new URL(`${base}/to-elsewhere`)))).toBe('url');
    expect(await outcome(picky(new URL(`${base}/image.jpg`)))).toBe('fetched 4 image/jpeg');
  });

  it('refuses plain http and loopback outside the emulator escape', async () => {
    expect(
      await outcome(guardedFetch({ ...options, allowLocal: false })(new URL(`${base}/image.jpg`))),
    ).toBe('scheme');
  });

  it('stops at the byte cap, and at one deadline across every hop', async () => {
    expect(await outcome(guardedFetch(options)(new URL(`${base}/large`)))).toBe('too large');
    expect(
      await outcome(guardedFetch({ ...options, timeoutMs: 180 })(new URL(`${base}/slow-hop`))),
    ).toBe('timeout');
  });
});
