import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/server';
import { loadConfig } from '../src/config';
import { call, register, setupApp } from './helpers';

// OWASP API6:2023 (sensitive business flows): creating offers, campaigns and applications, and
// browsing creators, have their own per-minute limit on top of the global one.
describe('limits on sensitive business flows', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    await (await setupApp()).close(); // runs the migrations once
    // The test config turns route limits up 1000 times; this file needs the real values.
    app = await buildApp({ cfg: { ...loadConfig(), ROUTE_RATE_LIMIT_SCALE: 1 } });
    await app.ready();
  });
  afterAll(async () => { await app.close(); });

  it('answers 429 once the offer limit is used, and other routes keep working', async () => {
    const biz = await register(app, 'business');
    const limit = 30 * app.ctx.cfg.ROUTE_RATE_LIMIT_SCALE;
    // Invalid bodies are rejected with 400, but each attempt still counts.
    for (let i = 0; i < limit; i++) {
      const r = await call(app, 'POST', '/v1/offers', biz.token, {});
      expect(r.status).not.toBe(429);
    }
    const blocked = await call<{ error: { code: string } }>(app, 'POST', '/v1/offers', biz.token, {});
    expect(blocked.status).toBe(429);
    // The limit is per route: a different route is not affected.
    const other = await call(app, 'GET', '/v1/deals', biz.token);
    expect(other.status).toBe(200);
  });

  it('limits creator browsing separately from offers', async () => {
    const biz = await register(app, 'business');
    const limit = 120 * app.ctx.cfg.ROUTE_RATE_LIMIT_SCALE;
    for (let i = 0; i < limit; i++) await call(app, 'GET', '/v1/creators', biz.token);
    expect((await call(app, 'GET', '/v1/creators', biz.token)).status).toBe(429);
  });
  it('limits dispute opening and offer acceptance on their own routes', async () => {
    const biz = await register(app, 'business');
    const id = '00000000-0000-4000-8000-000000000000';
    for (let i = 0; i < 10 * app.ctx.cfg.ROUTE_RATE_LIMIT_SCALE; i++) {
      const r = await call(app, 'POST', `/v1/deals/${id}/disputes`, biz.token, {});
      expect(r.status).not.toBe(429);
    }
    expect((await call(app, 'POST', `/v1/deals/${id}/disputes`, biz.token, {})).status).toBe(429);
    // Negative: using up the dispute limit does not block accepting (separate route counter).
    expect((await call(app, 'POST', `/v1/deals/${id}/accept`, biz.token, {})).status).not.toBe(429);
  });
});
