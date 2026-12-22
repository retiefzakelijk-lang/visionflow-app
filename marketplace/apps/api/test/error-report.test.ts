import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { reportError, scrub } from '../src/lib/error-report';
import { call, setupApp } from './helpers';

let app: FastifyInstance;
beforeAll(async () => {
  app = await setupApp();
});
afterAll(async () => app?.close());

describe('error reporting', () => {
  it('removes emails, tokens, numbers and query strings', () => {
    const out = scrub('fail for sara@example.com token eyJhbGciOi.eyJzdWIi.abc123 phone +971 50 459 8187 at /v1/x?code=123456', 500);
    expect(out).not.toMatch(/sara@example\.com/);
    expect(out).not.toMatch(/eyJ/);
    expect(out).not.toMatch(/459/);
    expect(out).not.toMatch(/123456/);
  });

  it('posts a scrubbed report to the webhook and never throws when it fails', async () => {
    const calls: string[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (_u: unknown, init?: { body?: string }) => {
      calls.push(String(init?.body));
      throw new Error('network down');
    }) as typeof fetch;
    try {
      reportError({ ERROR_WEBHOOK_URL: 'https://hooks.example.com/x', NODE_ENV: 'test' }, { error: () => undefined }, { source: 'api', message: 'boom for a@b.co' });
      await new Promise((r) => setTimeout(r, 20));
    } finally {
      globalThis.fetch = real;
    }
    expect(calls).toHaveLength(1);
    expect(calls[0]).not.toContain('a@b.co');
  });

  it('accepts a small crash report from the app and rejects an oversized or unknown one', async () => {
    const ok = await call(app, 'POST', '/v1/client-errors', undefined, { message: 'x is not a function', screen: 'screen', platform: 'ios' });
    expect(ok.status).toBe(204);
    const bad = await call(app, 'POST', '/v1/client-errors', undefined, { message: 'm', extra: 'not allowed' });
    expect(bad.status).toBe(400);
    const big = await call(app, 'POST', '/v1/client-errors', undefined, { message: 'm'.repeat(5000) });
    expect(big.status).toBe(400);
  });
});
