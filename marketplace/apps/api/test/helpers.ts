import { randomUUID } from 'node:crypto';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { buildApp } from '../src/server';
import { loadConfig } from '../src/config';
import { hashPassword } from '../src/auth/password';
import { sealSecret } from '../src/auth/secretbox';
import { newTotpSecret, totpAt } from '../src/auth/totp';
import { migrate } from '../src/scripts/migrate';
import { MockPaymentProvider } from '../src/providers/payments/mock';
import type { AuthSession, DealDetailDTO, LegalProfileDTO, OfferTermsInput } from '@cm/shared';

let migrated = false;

export async function setupApp(): Promise<FastifyInstance> {
  const cfg = loadConfig();
  if (!migrated) {
    await migrate(cfg.DATABASE_URL, { reset: true, log: () => undefined });
    migrated = true;
  }
  const app = await buildApp({ cfg });
  await app.ready();
  return app;
}

export const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082',
  'hex',
);
// Minimal ftyp-box header: enough for magic-byte sniffing as video/mp4.
export const MP4 = Buffer.concat([Buffer.from('000000186674797069736f6d0000020069736f6d69736f32', 'hex'), Buffer.alloc(64)]);

export function auth(token: string) {
  return { authorization: `Bearer ${token}` };
}

export async function call<T = unknown>(
  app: FastifyInstance,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  url: string,
  token?: string,
  payload?: unknown,
): Promise<{ status: number; body: T; res: LightMyRequestResponse }> {
  const res = await app.inject({ method, url, headers: token ? auth(token) : {}, payload: payload as never });
  let body: unknown = res.body;
  try {
    body = res.json();
  } catch {
    /* non-JSON */
  }
  return { status: res.statusCode, body: body as T, res };
}

export async function expectOk<T>(p: Promise<{ status: number; body: T }>, expected = [200, 201, 204]): Promise<T> {
  const r = await p;
  if (!expected.includes(r.status)) throw new Error(`Unexpected ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body;
}

async function latestCode(app: FastifyInstance, email: string): Promise<string> {
  const row = await app.ctx.db.sql.one<{ body: string }>(
    `SELECT body FROM outbound_messages WHERE recipient=$1 ORDER BY created_at DESC LIMIT 1`,
    [email],
  );
  return /(\d{6})/.exec(row.body)![1]!;
}

/** The code most recently sent to a mobile number, by SMS or WhatsApp. */
export async function latestPhoneCode(app: FastifyInstance, phone: string) {
  const row = await app.ctx.db.sql.one<{ body: string; channel: string }>(
    `SELECT body, channel FROM outbound_messages WHERE recipient=$1 AND channel IN ('sms','whatsapp') ORDER BY created_at DESC LIMIT 1`,
    [phone],
  );
  return { code: /(\d{6})/.exec(row.body)![1]!, channel: row.channel };
}

export async function register(app: FastifyInstance, role: 'business' | 'creator', opts: { verify?: boolean; verifyPhone?: boolean } = {}) {
  const email = `${role}-${randomUUID().slice(0, 8)}@test.example`;
  // Every account needs its own number, because a number can be verified on one account only.
  const phoneNumber = String(500000000 + Math.floor(Math.random() * 99999999));
  const session = await expectOk(
    call<AuthSession>(app, 'POST', '/v1/auth/register', undefined, {
      role,
      fullName: role === 'business' ? 'Test Owner' : 'Test Creator',
      email,
      password: 'correct-horse-42',
      confirmPassword: 'correct-horse-42',
      phoneCountryCode: '+971',
      phoneNumber,
      acceptTerms: true,
      acceptRules: true,
      marketingConsent: false,
    }),
  );
  if (opts.verify !== false) {
    const code = await latestCode(app, email);
    await expectOk(call(app, 'POST', '/v1/auth/verify', session.accessToken, { channel: 'email', code }));
    if (opts.verifyPhone !== false) {
      await expectOk(call(app, 'POST', '/v1/auth/phone/send', session.accessToken, { channel: 'sms' }));
      const sms = await latestPhoneCode(app, `+971${phoneNumber}`);
      await expectOk(call(app, 'POST', '/v1/auth/verify', session.accessToken, { channel: 'phone', code: sms.code }));
    }
  }
  return { email, phoneNumber, token: session.accessToken, refreshToken: session.refreshToken, userId: session.user.id };
}

export async function upload(app: FastifyInstance, token: string, purpose: string, opts: { mime?: string; bytes?: Buffer; dealId?: string } = {}) {
  const bytes = opts.bytes ?? PNG;
  const mime = opts.mime ?? 'image/png';
  const ticket = await expectOk(
    call<{ uploadId: string; uploadUrl: string }>(app, 'POST', '/v1/uploads', token, {
      purpose,
      fileName: mime.startsWith('video') ? 'clip.mp4' : mime === 'application/pdf' ? 'doc.pdf' : 'image.png',
      mimeType: mime,
      sizeBytes: bytes.length,
      dealId: opts.dealId ?? null,
    }),
  );
  const url = new URL(ticket.uploadUrl);
  const res = await app.inject({ method: 'PUT', url: url.pathname + url.search, headers: { 'content-type': mime }, payload: bytes });
  return { uploadId: ticket.uploadId, status: res.statusCode, body: res.json() };
}

export async function createBusiness(app: FastifyInstance, opts: { legal?: 'none' | 'submitted' | 'verified' } = {}) {
  const u = await register(app, 'business');
  await expectOk(
    call(app, 'PUT', '/v1/business/profile', u.token, {
      businessName: 'Test Café',
      businessType: 'cafe_restaurant',
      categorySlug: 'food',
      emirate: 'Dubai',
      city: 'Dubai',
      area: 'Jumeirah',
    }),
  );
  await expectOk(
    call(app, 'PUT', '/v1/business/preferences', u.token, { marketingGoal: 'awareness', preferredCategories: ['food'], preferredPlatforms: ['instagram'] }),
  );
  const me = await expectOk(call<{ business: { id: string } }>(app, 'GET', '/v1/me', u.token));
  if (opts.legal !== 'none') {
    await expectOk(submitBusinessLegal(app, u.token));
    // Staff approval is exercised through the API in legal.test.ts; here it is set directly.
    if (opts.legal !== 'submitted') await app.ctx.db.sql.exec(`UPDATE business_profiles SET verification_status='verified', status='active' WHERE id=$1`, [me.business.id]);
  }
  return { ...u, businessId: me.business.id };
}

export async function submitBusinessLegal(app: FastifyInstance, token: string, over: Record<string, unknown> = {}) {
  const licence = await upload(app, token, 'verification_document');
  return call<LegalProfileDTO>(app, 'PUT', '/v1/business/legal', token, {
    legalName: 'Test Trading LLC', tradeLicenceNumber: 'CN-1234567', licenceAuthority: 'Dubai Department of Economy and Tourism',
    licenceExpiresOn: new Date(Date.now() + 200 * 86400_000).toISOString().slice(0, 10), signatoryName: 'Test Owner', licenceUploadId: licence.uploadId, ...over,
  });
}

export async function submitCreatorLegal(app: FastifyInstance, token: string, over: Record<string, unknown> = {}) {
  const id = await upload(app, token, 'verification_document');
  return call<LegalProfileDTO>(app, 'PUT', '/v1/creator/legal', token, {
    legalName: 'Test Creator', dateOfBirth: '1996-04-12', residency: 'resident', idType: 'emirates_id', idUploadId: id.uploadId, ...over,
  });
}

export async function createAdmin(app: FastifyInstance, permissions: string[] = ['finance.refund', 'finance.payout', 'settings.manage'], role: 'admin' | 'support' = 'admin') {
  const email = `${role}-${randomUUID().slice(0, 8)}@test.example`;
  const secret = newTotpSecret();
  await app.ctx.db.sql.exec(
    `INSERT INTO users (email, password_hash, full_name, role, permissions, email_verified_at, mfa_secret, mfa_enabled_at) VALUES ($1,$2,'Test Admin',$3,$4,now(),$5,now())`,
    [email, await hashPassword('admin-password-42'), role, permissions, sealSecret(app.ctx.cfg, secret)],
  );
  const s = await expectOk(call<AuthSession>(app, 'POST', '/v1/auth/login', undefined, { email, password: 'admin-password-42', totp: totpAt(secret) }));
  return { token: s.accessToken, email, secret, userId: s.user.id };
}

export async function createCreator(app: FastifyInstance, admin: { token: string }, opts: { price?: number; deliveryMode?: 'posted' | 'ugc_only'; revisions?: number; payoutReady?: boolean; legal?: 'none' | 'submitted' | 'verified' } = {}) {
  const u = await register(app, 'creator');
  const avatar = await upload(app, u.token, 'avatar');
  await expectOk(
    call(app, 'PUT', '/v1/creator/profile', u.token, {
      avatarUploadId: avatar.uploadId,
      displayName: `Creator ${u.email.slice(8, 12)}`,
      bio: 'Food and lifestyle creator in Dubai.',
      emirate: 'Dubai',
      city: 'Dubai',
      languages: ['English', 'Arabic'],
      categorySlugs: ['food', 'lifestyle'],
    }),
  );
  await expectOk(
    call(app, 'PUT', '/v1/creator/social-accounts', u.token, {
      platform: 'instagram', handle: '@testcreator', profileUrl: 'https://instagram.com/testcreator', followers: 48000, avgViews: 12400, avgLikes: 2200, avgComments: 104, uaeAudienceBps: 8200,
    }),
  );
  for (let i = 0; i < 3; i++) {
    const up = await upload(app, u.token, 'portfolio');
    await expectOk(call(app, 'POST', '/v1/creator/portfolio', u.token, { uploadId: up.uploadId, format: 'image', platform: 'instagram', rightsConfirmed: true }));
  }
  const profile = await expectOk(
    call<{ id: string; packages: { id: string }[] }>(app, 'POST', '/v1/creator/packages', u.token, {
      title: 'One Instagram Reel',
      platform: 'instagram',
      deliverableType: 'reel',
      quantity: 1,
      maxDurationSeconds: 30,
      deliveryMode: opts.deliveryMode ?? 'posted',
      price: opts.price ?? 120000,
      deliveryDays: 7,
      revisionsIncluded: opts.revisions ?? 1,
      usageRights: 'Organic use on brand channels for 30 days',
    }),
  );
  await expectOk(call(app, 'POST', '/v1/creator/submit', u.token));
  await expectOk(call(app, 'POST', `/v1/admin/creators/${profile.id}/review`, admin.token, { decision: 'approve' }));
  if (opts.legal !== 'none') {
    await expectOk(submitCreatorLegal(app, u.token));
    if (opts.legal !== 'submitted') await expectOk(call(app, 'POST', `/v1/admin/creators/${profile.id}/identity-review`, admin.token, { decision: 'approve' }));
  }
  if (opts.payoutReady !== false) {
    const link = await expectOk(call<{ url: string }>(app, 'POST', '/v1/creator/payout-onboarding', u.token));
    const ref = link.url.split('/').pop()!;
    await app.inject({ method: 'POST', url: `/sandbox/onboarding/${ref}/complete`, headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' }, payload: '' });
  }
  return { ...u, creatorId: profile.id, packageId: profile.packages[0]!.id };
}

export function terms(over: Partial<OfferTermsInput> = {}): OfferTermsInput {
  return {
    platform: 'instagram',
    deliverableType: 'reel',
    quantity: 1,
    maxDurationSeconds: 30,
    deliveryMode: 'posted',
    deadlineDays: 7,
    revisionsIncluded: 1,
    brandTags: ['palmandbean'],
    hashtags: ['dubaieats'],
    disclosureText: '#ad',
    usageRights: 'Organic use on brand channels for 30 days',
    price: 120000,
    ...over,
  };
}

export async function sendOffer(app: FastifyInstance, business: { token: string }, creatorId: string, t: Partial<OfferTermsInput> = {}) {
  return expectOk(call<DealDetailDTO>(app, 'POST', '/v1/offers', business.token, { creatorId, terms: terms(t) }));
}

export async function agreedDeal(app: FastifyInstance, business: { token: string }, creator: { token: string; creatorId: string }, t: Partial<OfferTermsInput> = {}) {
  const deal = await sendOffer(app, business, creator.creatorId, t);
  return expectOk(call<DealDetailDTO>(app, 'POST', `/v1/deals/${deal.id}/accept`, creator.token, { offerVersionId: deal.activeOffer!.id }));
}

export function mock(app: FastifyInstance) {
  return app.ctx.payments as MockPaymentProvider;
}

/** Start checkout and complete it on the sandbox page with the given outcome. */
export async function payDeal(app: FastifyInstance, business: { token: string }, dealId: string, outcome: 'succeeded' | 'failed' | 'cancelled' = 'succeeded') {
  const quote = await expectOk(call<{ quote: { businessTotal: number } }>(app, 'GET', `/v1/deals/${dealId}/checkout`, business.token));
  const session = await expectOk(
    call<{ paymentId: string; checkoutUrl: string }>(app, 'POST', `/v1/deals/${dealId}/checkout`, business.token, {
      expectedTotal: quote.quote.businessTotal,
      agreeToTerms: true,
      idempotencyKey: randomUUID(),
    }),
  );
  const ref = session.checkoutUrl.split('/').pop()!;
  await app.inject({ method: 'POST', url: `/sandbox/checkout/${ref}/complete`, headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' }, payload: `outcome=${outcome}` });
  return { ...session, providerReference: ref, total: quote.quote.businessTotal };
}

export async function getDeal(app: FastifyInstance, token: string, id: string) {
  return expectOk(call<DealDetailDTO>(app, 'GET', `/v1/deals/${id}`, token));
}
