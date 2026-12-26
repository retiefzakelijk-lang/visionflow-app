import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/server';
import { loadConfig } from '../src/config';
import { setupApp } from './helpers';

// Run 10: webhook routes are public, so they have a body cap and a per-IP limit (they were unlimited).
describe('webhook limits', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    await (await setupApp()).close();
    app = await buildApp({ cfg: { ...loadConfig(), WEBHOOK_RATE_LIMIT_MAX: 3, WEBHOOK_BODY_LIMIT_BYTES: 2048 } });
    await app.ready();
  });
  afterAll(async () => { await app.close(); });
  const post = (url: string, payload: string) => app.inject({ method: 'POST', url, headers: { 'content-type': 'application/json' }, payload });

  it('negative: a body over the cap is refused with 413 before any signature work', async () => {
    const res = await post('/v1/webhooks/didit', JSON.stringify({ pad: 'x'.repeat(5000) }));
    expect(res.statusCode).toBe(413);
  });

  it('negative: a flood of unsigned calls from one IP is answered with 429', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) codes.push((await post('/v1/webhooks/didit', '{}')).statusCode);
    expect(codes).toContain(429);
    // Before the limit, an unsigned call is still just refused (not accepted).
    expect(codes[0]).not.toBe(200);
  });
});
