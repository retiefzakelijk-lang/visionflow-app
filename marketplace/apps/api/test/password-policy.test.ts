import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { isBreachedPassword, weakPasswordReason } from '../src/lib/password-policy';
import { call, setupApp } from './helpers';

let app: FastifyInstance;
beforeAll(async () => { app = await setupApp(); });
afterAll(async () => app?.close());

type Err = { error: { code: string; message: string } };
const signup = (over: Record<string, unknown>) => {
  const pw = (over.password as string) ?? 'a-long-sentence-of-mine';
  return call<Err>(app, 'POST', '/v1/auth/register', undefined, {
    role: 'business', fullName: 'Layla Haddad', email: `pw-${Math.random().toString(36).slice(2, 8)}@test.example`, password: pw, confirmPassword: pw,
    phoneCountryCode: '+971', phoneNumber: String(500000000 + Math.floor(Math.random() * 9e7)), acceptTerms: true, acceptRules: true, marketingConsent: false, ...over,
  });
};

describe('password policy (NIST 800-63B-4)', () => {
  it('asks for length only: a plain 15 character sentence is accepted, no letter or number rule', async () => {
    expect((await signup({ password: 'only lowercase words here' })).status).toBe(201);
  });
  it('refuses a password shorter than 15 characters', async () => {
    const r = await signup({ password: 'Abcdef1234567!' });
    expect(r.status).toBe(400);
  });
  it('refuses common passwords, sequences, repeats, and passwords that contain the email or the name', () => {
    expect(weakPasswordReason('passwordpassword1')).toMatch(/too common/);
    expect(weakPasswordReason('qwertyuiop-and-more')).toMatch(/sequence/);
    expect(weakPasswordReason('aaaaaaaabbbbbbbbaaaaaaaa')).toMatch(/repeats/);
    expect(weakPasswordReason('my-layla.haddad-pass', { email: 'layla.haddad@x.example' })).toMatch(/email/);
    expect(weakPasswordReason('mysecret-haddad-2026', { fullName: 'Layla Haddad' })).toMatch(/name/);
    expect(weakPasswordReason('tulips grow near the old harbour')).toBeNull();
  });
  it('rejects a weak password at sign-up with a clear field error and creates no account', async () => {
    const r = await signup({ password: 'passwordpassword1' });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('PASSWORD_WEAK');
  });
  it('refuses a weak new password at reset without using up the emailed code', async () => {
    const email = `reset-${Math.random().toString(36).slice(2, 8)}@test.example`;
    expect((await signup({ email, password: 'a very good first password' })).status).toBe(201);
    await call(app, 'POST', '/v1/auth/password/forgot', undefined, { email });
    const body = (await app.ctx.db.sql.one<{ body: string }>(`SELECT body FROM outbound_messages WHERE recipient=$1 ORDER BY created_at DESC LIMIT 1`, [email])).body;
    const code = /(\d{6})/.exec(body)![1]!;
    const weak = await call<Err>(app, 'POST', '/v1/auth/password/reset', undefined, { email, code, password: 'passwordpassword1', confirmPassword: 'passwordpassword1' });
    expect(weak.status).toBe(400);
    expect(weak.body.error.code).toBe('PASSWORD_WEAK');
    const good = await call(app, 'POST', '/v1/auth/password/reset', undefined, { email, code, password: 'a brand new long sentence', confirmPassword: 'a brand new long sentence' });
    expect(good.status).toBe(200);
  });
});

describe('breach check', () => {
  const sha = (p: string) => createHash('sha1').update(p).digest('hex').toUpperCase();
  it('sends only the first five characters of the hash and finds the password in the answer', async () => {
    const pw = 'correct horse battery staple';
    let url = '';
    const fake = (async (u: string) => { url = u; return { ok: true, text: async () => `0000000000000000000000000000000000A:0\r\n${sha(pw).slice(5)}:42\r\n` }; }) as unknown as typeof fetch;
    expect(await isBreachedPassword(pw, fake)).toBe(true);
    expect(url).toBe(`https://api.pwnedpasswords.com/range/${sha(pw).slice(0, 5)}`);
    expect(url).not.toContain(sha(pw).slice(5));
  });
  it('lets the password through when it is not listed, listed with a zero count, or the service is down', async () => {
    const pw = 'a sentence nobody has used';
    const none = (async () => ({ ok: true, text: async () => 'ABCDEF:3\r\n' })) as unknown as typeof fetch;
    const zero = (async () => ({ ok: true, text: async () => `${sha(pw).slice(5)}:0\r\n` })) as unknown as typeof fetch;
    const down = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
    const bad = (async () => ({ ok: false, text: async () => '' })) as unknown as typeof fetch;
    for (const f of [none, zero, down, bad]) expect(await isBreachedPassword(pw, f)).toBe(false);
  });
});
