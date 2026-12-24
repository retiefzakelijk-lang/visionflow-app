import { createHash } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { call, expectOk, register, setupApp } from './helpers';
import { isBreachedPassword } from '../src/services/password-breach';

let app: FastifyInstance;
beforeAll(async () => {
  app = await setupApp();
});
afterAll(async () => app?.close());
afterEach(() => {
  app.ctx.cfg.PASSWORD_BREACH_CHECK = false;
  vi.unstubAllGlobals();
});

const PW = 'correct-horse-42';
const sha1 = (p: string) => createHash('sha1').update(p).digest('hex').toUpperCase();
function rangeResponse(password: string, count: number) {
  return async (url: string | URL | Request) => {
    const prefix = String(url).split('/range/')[1];
    expect(prefix).toHaveLength(5); // only the prefix is ever sent
    expect(String(url)).not.toContain(password);
    const suffix = sha1(password).slice(5);
    return new Response(`0000000000000000000000000000000000A:0\n${suffix}:${count}\n`, { status: 200 });
  };
}

describe('breached password check', () => {
  it('does nothing and makes no request while switched off', async () => {
    const f = vi.fn();
    expect(await isBreachedPassword({ PASSWORD_BREACH_CHECK: false }, 'anything-at-all-123', f as unknown as typeof fetch)).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });

  it('flags a password found in the range, ignores padded zero rows, and sends only a 5-character prefix', async () => {
    const pw = 'sunset-river-banana-55';
    expect(await isBreachedPassword({ PASSWORD_BREACH_CHECK: true }, pw, rangeResponse(pw, 42) as unknown as typeof fetch)).toBe(true);
    expect(await isBreachedPassword({ PASSWORD_BREACH_CHECK: true }, pw, rangeResponse(pw, 0) as unknown as typeof fetch)).toBe(false);
  });

  it('accepts the password when the service is down or errors', async () => {
    const down = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
    const bad = (async () => new Response('x', { status: 503 })) as unknown as typeof fetch;
    expect(await isBreachedPassword({ PASSWORD_BREACH_CHECK: true }, 'some-long-passphrase-9', down)).toBe(false);
    expect(await isBreachedPassword({ PASSWORD_BREACH_CHECK: true }, 'some-long-passphrase-9', bad)).toBe(false);
  });

  it('rejects a breached password when changing it, and leaves the old password working', async () => {
    const u = await register(app, 'creator');
    const leaked = 'leaked-but-long-enough-77';
    app.ctx.cfg.PASSWORD_BREACH_CHECK = true;
    vi.stubGlobal('fetch', rangeResponse(leaked, 9001));
    const r = await call<{ error: { code: string } }>(app, 'POST', '/v1/me/password', u.token, { currentPassword: PW, password: leaked, confirmPassword: leaked, refreshToken: u.refreshToken });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('PASSWORD_BREACHED');
    await expectOk(call(app, 'POST', '/v1/auth/login', undefined, { email: u.email, password: PW }));
  });
});
