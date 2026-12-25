import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/server';
import { loadConfig } from '../src/config';
import { call, register, setupApp } from './helpers';

// Run 7: limits for signed-in users are counted per user, not per shared IP (carrier NAT).
describe('rate limit key', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    await (await setupApp()).close();
    app = await buildApp({ cfg: { ...loadConfig(), ROUTE_RATE_LIMIT_SCALE: 1, RATE_LIMIT_MAX: 1000 } });
    await app.ready();
  });
  afterAll(async () => { await app.close(); });

  it('one user using up a limit does not block another user on the same IP', async () => {
    const a = await register(app, 'business');
    const b = await register(app, 'business');
    for (let i = 0; i < 10; i++) await call(app, 'POST', '/v1/reports', a.token, {});
    expect((await call(app, 'POST', '/v1/reports', a.token, {})).status).toBe(429);
    // Same IP in tests, different user: still allowed (validation error, not 429).
    expect((await call(app, 'POST', '/v1/reports', b.token, {})).status).not.toBe(429);
  });

  it('negative: signed-out requests are still counted per IP', async () => {
    const limit = 5;
    const tight = await buildApp({ cfg: { ...loadConfig(), RATE_LIMIT_MAX: limit } });
    await tight.ready();
    try {
      for (let i = 0; i < limit; i++) await call(tight, 'GET', '/v1/config');
      expect((await call(tight, 'GET', '/v1/config')).status).toBe(429);
    } finally { await tight.close(); }
  });
});
