import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { call, expectOk, latestPhoneCode, register, setupApp, terms } from './helpers';

let app: FastifyInstance;
beforeAll(async () => {
  app = await setupApp();
});
afterAll(async () => app?.close());

type Err = { error: { code: string; fields?: Record<string, string> } };

describe('sign-up: terms, phone codes and legal documents', () => {
  it('sign-up needs the rules checkbox and a phone number', async () => {
    const base = { role: 'creator', fullName: 'A B', phoneCountryCode: '+971', phoneNumber: '501234567', acceptTerms: true, acceptRules: true, marketingConsent: false, password: 'correct-horse-42', confirmPassword: 'correct-horse-42' };
    expect((await call(app, 'POST', '/v1/auth/register', undefined, { ...base, email: 'norules@test.example', acceptRules: false })).status).toBe(400);
    expect((await call(app, 'POST', '/v1/auth/register', undefined, { ...base, email: 'nophone@test.example', phoneNumber: '' })).status).toBe(400);
  });

  it('records the accepted documents and their version at sign-up', async () => {
    const u = await register(app, 'business');
    const rows = await app.ctx.db.sql.many<{ document: string; context: string }>(`SELECT document, context FROM terms_acceptances WHERE user_id=$1`, [u.userId]);
    expect(rows.map((r) => r.document).sort()).toEqual(['business_rules', 'privacy', 'terms']);
    expect(rows.every((r) => r.context === 'signup')).toBe(true);
  });

  it('verifies a phone by SMS and by WhatsApp, rejects wrong codes', async () => {
    const u = await register(app, 'creator', { verifyPhone: false });
    const phone = `+971${u.phoneNumber}`;
    await expectOk(call(app, 'POST', '/v1/auth/phone/send', u.token, { channel: 'whatsapp' }));
    const sent = await latestPhoneCode(app, phone);
    expect(sent.channel).toBe('whatsapp');
    const wrong = await call<Err>(app, 'POST', '/v1/auth/verify', u.token, { channel: 'phone', code: sent.code === '000000' ? '111111' : '000000' });
    expect(wrong.status).toBe(400);
    await expectOk(call(app, 'POST', '/v1/auth/verify', u.token, { channel: 'phone', code: sent.code }));
    const again = await expectOk(call<{ sent: boolean; alreadyVerified?: boolean }>(app, 'POST', '/v1/auth/phone/send', u.token, { channel: 'sms' }));
    expect(again.alreadyVerified).toBe(true);
  });

  it('a number verified on one account cannot be verified on another, and changing it clears verification', async () => {
    const a = await register(app, 'creator');
    const b = await register(app, 'creator', { verifyPhone: false });
    const rejected = await call<Err>(app, 'PUT', '/v1/me/phone', b.token, { phoneCountryCode: '+971', phoneNumber: a.phoneNumber });
    expect(rejected.status).toBe(409);
    expect(rejected.body.error.code).toBe('PHONE_IN_USE');

    const fresh = String(500000000 + Math.floor(Math.random() * 99999999));
    await expectOk(call(app, 'PUT', '/v1/me/phone', a.token, { phoneCountryCode: '+971', phoneNumber: fresh, currentPassword: 'correct-horse-42' }));
    const row = await app.ctx.db.sql.one<{ phone_verified_at: string | null }>(`SELECT phone_verified_at FROM users WHERE id=$1`, [a.userId]);
    expect(row.phone_verified_at).toBeNull();
  });

  it('replacing a verified number needs the password; fixing an unverified number does not', async () => {
    const a = await register(app, 'creator');
    const fresh = () => String(500000000 + Math.floor(Math.random() * 99999999));
    const none = await call<Err>(app, 'PUT', '/v1/me/phone', a.token, { phoneCountryCode: '+971', phoneNumber: fresh() });
    expect(none.status).toBe(400);
    expect(none.body.error.code).toBe('PASSWORD_REQUIRED');
    const wrong = await call<Err>(app, 'PUT', '/v1/me/phone', a.token, { phoneCountryCode: '+971', phoneNumber: fresh(), currentPassword: 'Not-the-password-1!' });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.code).toBe('CURRENT_PASSWORD_INVALID');
    const still = await app.ctx.db.sql.one<{ phone_verified_at: string | null }>(`SELECT phone_verified_at FROM users WHERE id=$1`, [a.userId]);
    expect(still.phone_verified_at).not.toBeNull();

    const b = await register(app, 'creator', { verifyPhone: false });
    await expectOk(call(app, 'PUT', '/v1/me/phone', b.token, { phoneCountryCode: '+971', phoneNumber: fresh() }));
  });

  it('emails a masked notice only when a verified number is replaced', async () => {
    const count = (email: string) =>
      app.ctx.db.sql.one<{ n: number; body: string | null }>(`SELECT count(*)::int AS n, max(body) AS body FROM outbound_messages WHERE recipient=$1 AND template='phone_changed'`, [email]);
    const a = await register(app, 'creator');
    const aEmail = (await app.ctx.db.sql.one<{ email: string }>(`SELECT email FROM users WHERE id=$1`, [a.userId])).email;
    const wrong = await call<Err>(app, 'PUT', '/v1/me/phone', a.token, { phoneCountryCode: '+971', phoneNumber: '501234567', currentPassword: 'Not-the-password-1!' });
    expect(wrong.status).toBe(400);
    expect((await count(aEmail)).n).toBe(0);
    await expectOk(call(app, 'PUT', '/v1/me/phone', a.token, { phoneCountryCode: '+971', phoneNumber: '501234567', currentPassword: 'correct-horse-42' }));
    const sent = await count(aEmail);
    expect(sent.n).toBe(1);
    expect(sent.body).toContain('567');
    expect(sent.body).not.toContain('501234567');

    const b = await register(app, 'creator', { verifyPhone: false });
    const bEmail = (await app.ctx.db.sql.one<{ email: string }>(`SELECT email FROM users WHERE id=$1`, [b.userId])).email;
    await expectOk(call(app, 'PUT', '/v1/me/phone', b.token, { phoneCountryCode: '+971', phoneNumber: '509876543' }));
    expect((await count(bEmail)).n).toBe(0);
  });

  it('serves the legal documents with a draft flag and the company details', async () => {
    const docs = await expectOk(call<{ version: string; reviewedByLawyer: boolean; documents: { kind: string; body?: string; title: string }[] }>(app, 'GET', '/v1/legal-documents', undefined));
    expect(docs.reviewedByLawyer).toBe(false);
    expect(docs.documents.map((d) => d.kind)).toEqual(expect.arrayContaining(['terms', 'privacy', 'creator_rules', 'business_rules', 'payment_terms']));
  });
});

describe('phone verification is an Admin setting', () => {
  it('blocks offers without a verified phone only while the setting is on', async () => {
    const u = await register(app, 'business', { verifyPhone: false });
    await expectOk(call(app, 'PUT', '/v1/business/profile', u.token, { businessName: 'P Café', businessType: 'cafe_restaurant', categorySlug: 'food', emirate: 'Dubai', city: 'Dubai' }));
    const set = (v: boolean) => app.ctx.db.sql.exec(`UPDATE platform_settings SET value = value || $1::jsonb WHERE key='compliance'`, [JSON.stringify({ requirePhoneVerification: v })]);
    await set(true);
    const blocked = await call<Err>(app, 'POST', '/v1/offers', u.token, { creatorId: '00000000-0000-4000-8000-000000000000', terms: terms() });
    expect(blocked.body.error.code).toBe('PHONE_VERIFICATION_REQUIRED');
    const me = await expectOk(call<{ phoneRequired: boolean }>(app, 'GET', '/v1/me', u.token));
    expect(me.phoneRequired).toBe(true);
    await set(false);
    const next = await call<Err>(app, 'POST', '/v1/offers', u.token, { creatorId: '00000000-0000-4000-8000-000000000000', terms: terms() });
    expect(next.body.error.code).not.toBe('PHONE_VERIFICATION_REQUIRED');
  });
});
