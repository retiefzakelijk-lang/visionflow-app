/**
 * Local demo seed. Drives the real API in-process (the same code paths the integration tests
 * cover), so every record is in a state the product can actually reach. Afterwards all seeded
 * rows are flagged is_demo = true and the apps label them "Sample data".
 *
 * Usage: pnpm db:seed   (refuses to run with NODE_ENV=production)
 *
 * Demo accounts use the password in SEED_DEMO_PASSWORD (default "demo-password-2026"). The demo
 * admin gets a random password and TOTP secret unless SEED_ADMIN_PASSWORD is set; both are
 * printed once to this terminal and never written to the repository.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import type { FastifyInstance } from 'fastify';
import { loadConfig } from '../config';
import { buildApp } from '../server';
import { hashPassword } from '../auth/password';
import { newTotpSecret, otpauthUrl, totpAt } from '../auth/totp';
import type { AuthSession, DealDetailDTO, OfferTermsInput } from '@cm/shared';

const DEMO_DOMAIN = 'demo.creator-marketplace.local';

// ---------- tiny PNG encoder for placeholder imagery (solid colour) ----------
function crc32(buf: Buffer) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}
function chunk(type: string, data: Buffer) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function solidPng(hex: string, w = 240, h = 300) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2; // truecolour
  const row = Buffer.alloc(1 + w * 3);
  for (let x = 0; x < w; x++) row.set([r, g, b], 1 + x * 3);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const MP4 = Buffer.concat([Buffer.from('000000186674797069736f6d0000020069736f6d69736f32', 'hex'), Buffer.alloc(64)]);

// ---------- in-process API client ----------
class Client {
  constructor(private app: FastifyInstance) {}
  async req<T>(method: 'GET' | 'POST' | 'PUT', url: string, token?: string, payload?: unknown): Promise<T> {
    const res = await this.app.inject({ method, url, headers: token ? { authorization: `Bearer ${token}` } : {}, payload: payload as never });
    if (res.statusCode >= 400) throw new Error(`${method} ${url} -> ${res.statusCode}: ${res.body}`);
    return (res.body ? res.json() : undefined) as T;
  }
  async upload(token: string, purpose: string, bytes: Buffer, mime: string, dealId?: string) {
    const t = await this.req<{ uploadId: string; uploadUrl: string }>('POST', '/v1/uploads', token, {
      purpose, fileName: mime === 'video/mp4' ? 'clip.mp4' : 'image.png', mimeType: mime, sizeBytes: bytes.length, dealId: dealId ?? null,
    });
    const u = new URL(t.uploadUrl);
    const res = await this.app.inject({ method: 'PUT', url: u.pathname + u.search, headers: { 'content-type': mime }, payload: bytes });
    if (res.statusCode >= 400) throw new Error(`upload failed: ${res.body}`);
    return t.uploadId;
  }
  form(url: string, body: string) {
    return this.app.inject({ method: 'POST', url, headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' }, payload: body });
  }
}

async function main() {
  const cfg = { ...loadConfig(), LOG_LEVEL: 'warn' as const, RUN_JOBS: false };
  if (cfg.NODE_ENV === 'production') throw new Error('The demo seed never runs in production.');
  if (cfg.PAYMENT_PROVIDER !== 'mock') throw new Error('The demo seed needs PAYMENT_PROVIDER=mock (sandbox).');
  const demoPassword = process.env.SEED_DEMO_PASSWORD ?? 'demo-password-2026';
  const app = await buildApp({ cfg });
  await app.ready();
  const api = new Client(app);
  const sql = app.ctx.db.sql;

  const existing = await sql.maybe(`SELECT 1 FROM users WHERE email LIKE $1 LIMIT 1`, [`%@${DEMO_DOMAIN}`]);
  if (existing) {
    console.log('Demo data already present. Run `pnpm db:reset` for a clean database.');
    await app.close();
    return;
  }

  // ---- admin (local only) ----
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? randomBytes(12).toString('base64url');
  const adminSecret = newTotpSecret();
  const adminEmail = `admin@${DEMO_DOMAIN}`;
  await sql.exec(
    `INSERT INTO users (email, password_hash, full_name, role, permissions, email_verified_at, mfa_secret, mfa_enabled_at, is_demo)
     VALUES ($1,$2,'Demo Admin','admin',$3,now(),$4,now(),true)`,
    [adminEmail, await hashPassword(adminPassword), ['finance.refund', 'finance.payout', 'settings.manage'], adminSecret],
  );
  const admin = await api.req<AuthSession>('POST', '/v1/auth/login', undefined, { email: adminEmail, password: adminPassword, totp: totpAt(adminSecret) });

  async function account(role: 'business' | 'creator', local: string, fullName: string) {
    const email = `${local}@${DEMO_DOMAIN}`;
    const s = await api.req<AuthSession>('POST', '/v1/auth/register', undefined, {
      role, fullName, email, password: demoPassword, confirmPassword: demoPassword, phoneCountryCode: '+971', phoneNumber: '500000000', acceptTerms: true, marketingConsent: false,
    });
    const msg = await sql.one<{ body: string }>(`SELECT body FROM outbound_messages WHERE recipient=$1 ORDER BY created_at DESC LIMIT 1`, [email]);
    await api.req('POST', '/v1/auth/verify', s.accessToken, { channel: 'email', code: /(\d{6})/.exec(msg.body)![1] });
    return { email, token: s.accessToken };
  }

  // ---- business ----
  const biz = await account('business', 'palmandbean', 'Mariam H.');
  await api.req('PUT', '/v1/business/profile', biz.token, {
    businessName: 'Palm & Bean Café', businessType: 'cafe_restaurant', categorySlug: 'food', emirate: 'Dubai', city: 'Dubai', area: 'Jumeirah',
    description: 'Sample business for demonstration. Neighbourhood café serving specialty coffee and all-day breakfast.',
  });
  await api.req('PUT', '/v1/business/preferences', biz.token, { marketingGoal: 'awareness', preferredCategories: ['food', 'lifestyle'], preferredPlatforms: ['instagram', 'tiktok'] });
  // Sample legal details so the demo business can pay. Clearly sample values, checked by the demo admin.
  const inAYear = new Date(Date.now() + 365 * 86400_000).toISOString().slice(0, 10);
  const me = await api.req<{ business: { id: string } }>('GET', '/v1/me', biz.token);
  await api.req('PUT', '/v1/business/legal', biz.token, {
    legalName: 'Palm and Bean Cafe LLC (sample)', tradeLicenceNumber: 'SAMPLE-0001', licenceAuthority: 'Sample licensing authority', licenceExpiresOn: inAYear,
    signatoryName: 'Mariam H.', signatoryRole: 'Owner', licenceUploadId: await api.upload(biz.token, 'verification_document', solidPng('#D8D2C4', 200, 280), 'image/png'),
  });
  await api.req('POST', `/v1/admin/businesses/${me.business.id}/review`, admin.accessToken, { decision: 'approve' });

  // ---- creators (sample numbers, creator-submitted, never shown as verified) ----
  const creatorDefs = [
    { local: 'layla', name: 'Layla K.', bio: 'Sample profile. Food and café culture across Dubai.', cats: ['food', 'lifestyle'], colour: '#C96F4A', followers: 48000, avgViews: 12400, likes: 2200, comments: 104, uae: 8200, price: 120000, mode: 'posted' as const, platform: 'instagram' as const, deliverable: 'reel' as const },
    { local: 'omar', name: 'Omar S.', bio: 'Sample profile. Training, recovery and healthy eating.', cats: ['fitness'], colour: '#3E6B5A', followers: 31000, avgViews: 8100, likes: 1650, comments: 86, uae: 7600, price: 90000, mode: 'posted' as const, platform: 'instagram' as const, deliverable: 'reel' as const },
    { local: 'nadia', name: 'Nadia R.', bio: 'Sample profile. Skincare routines and honest beauty reviews.', cats: ['beauty', 'lifestyle'], colour: '#8E5A7B', followers: 26000, avgViews: 6900, likes: 1000, comments: 66, uae: 7100, price: 75000, mode: 'posted' as const, platform: 'tiktok' as const, deliverable: 'tiktok_video' as const },
    { local: 'sara', name: 'Sara M.', bio: 'Sample profile. UGC videos for brands: unboxings, how-tos and testimonials.', cats: ['ugc', 'lifestyle'], colour: '#4A6FA5', followers: 12000, avgViews: 3200, likes: 700, comments: 44, uae: 6800, price: 50000, mode: 'ugc_only' as const, platform: 'instagram' as const, deliverable: 'reel' as const },
  ];
  const creators: Record<string, { token: string; creatorId: string; packageId: string; def: (typeof creatorDefs)[number] }> = {};
  for (const d of creatorDefs) {
    const u = await account('creator', d.local, d.name);
    await api.req('PUT', '/v1/creator/profile', u.token, { displayName: d.name, bio: d.bio, emirate: 'Dubai', city: 'Dubai', languages: ['English', 'Arabic'], categorySlugs: d.cats });
    const avatar = await api.upload(u.token, 'avatar', solidPng(d.colour, 120, 120), 'image/png');
    await api.req('PUT', '/v1/creator/profile', u.token, { displayName: d.name, bio: d.bio, emirate: 'Dubai', city: 'Dubai', languages: ['English', 'Arabic'], categorySlugs: d.cats, avatarUploadId: avatar }).catch(() => undefined);
    await api.req('PUT', '/v1/creator/social-accounts', u.token, {
      platform: d.platform, handle: `@${d.local}.sample`, profileUrl: `https://${d.platform}.com/${d.local}.sample`, followers: d.followers, avgViews: d.avgViews, avgLikes: d.likes, avgComments: d.comments, uaeAudienceBps: d.uae,
    });
    for (let i = 0; i < 3; i++) {
      const up = await api.upload(u.token, 'portfolio', solidPng(d.colour), 'image/png');
      await api.req('POST', '/v1/creator/portfolio', u.token, { uploadId: up, format: 'image', platform: d.platform, rightsConfirmed: true });
    }
    const profile = await api.req<{ id: string; packages: { id: string }[] }>('POST', '/v1/creator/packages', u.token, {
      title: d.mode === 'ugc_only' ? 'One UGC video (no posting)' : `One ${d.platform === 'tiktok' ? 'TikTok video' : 'Instagram Reel'}`,
      platform: d.platform, deliverableType: d.deliverable, quantity: 1, maxDurationSeconds: 45, deliveryMode: d.mode, price: d.price, deliveryDays: 7, revisionsIncluded: 1,
      usageRights: 'Organic use on brand channels for 30 days',
    });
    await api.req('POST', '/v1/creator/submit', u.token);
    await api.req('POST', `/v1/admin/creators/${profile.id}/review`, admin.accessToken, { decision: 'approve' });
    // Nadia is left waiting for an identity decision so the demo shows that state too.
    await api.req('PUT', '/v1/creator/legal', u.token, {
      legalName: `${d.name} (sample)`, dateOfBirth: '1995-05-20', residency: 'resident', idType: 'emirates_id',
      idUploadId: await api.upload(u.token, 'verification_document', solidPng('#D8D2C4', 280, 180), 'image/png'),
    });
    if (d.local !== 'nadia') await api.req('POST', `/v1/admin/creators/${profile.id}/identity-review`, admin.accessToken, { decision: 'approve' });
    const link = await api.req<{ url: string }>('POST', '/v1/creator/payout-onboarding', u.token);
    await api.form(`/sandbox/onboarding/${link.url.split('/').pop()}/complete`, '');
    creators[d.local] = { token: u.token, creatorId: profile.id, packageId: profile.packages[0]!.id, def: d };
  }

  const termsFor = (c: (typeof creators)[string], over: Partial<OfferTermsInput> = {}): OfferTermsInput => ({
    platform: c.def.platform, deliverableType: c.def.deliverable, quantity: 1, maxDurationSeconds: 45, deliveryMode: c.def.mode, deadlineDays: 7, revisionsIncluded: 1,
    brandTags: ['palmandbean'], hashtags: ['dubaieats'], disclosureText: '#ad', usageRights: 'Organic use on brand channels for 30 days',
    price: c.def.price, packageId: c.packageId, productDetails: 'Weekend brunch menu (sample brief).', ...over,
  });
  const offer = (c: (typeof creators)[string], over?: Partial<OfferTermsInput>) =>
    api.req<DealDetailDTO>('POST', '/v1/offers', biz.token, { creatorId: c.creatorId, terms: termsFor(c, over), message: 'Sample offer for demonstration.' });
  const accept = (c: (typeof creators)[string], d: DealDetailDTO) => api.req<DealDetailDTO>('POST', `/v1/deals/${d.id}/accept`, c.token, { offerVersionId: d.activeOffer!.id });
  async function pay(d: DealDetailDTO) {
    const q = await api.req<{ quote: { businessTotal: number } }>('GET', `/v1/deals/${d.id}/checkout`, biz.token);
    const s = await api.req<{ checkoutUrl: string }>('POST', `/v1/deals/${d.id}/checkout`, biz.token, { expectedTotal: q.quote.businessTotal, agreeToTerms: true, idempotencyKey: randomUUID() });
    await api.form(`/sandbox/checkout/${s.checkoutUrl.split('/').pop()}/complete`, 'outcome=succeeded');
  }
  async function submit(c: (typeof creators)[string], d: DealDetailDTO, caption = '#dubaieats Weekend brunch at @palmandbean #ad') {
    const f = await api.upload(c.token, 'content', MP4, 'video/mp4', d.id);
    return api.req<DealDetailDTO>('POST', `/v1/deals/${d.id}/submissions`, c.token, { uploadIds: [f], platform: c.def.platform, caption, durationSeconds: 32 });
  }
  const { layla, omar, nadia, sara } = creators as Record<'layla' | 'omar' | 'nadia' | 'sara', (typeof creators)[string]>;

  // 1. Negotiating: Nadia countered.
  const n1 = await offer(nadia, { price: 65000 });
  await api.req('POST', `/v1/deals/${n1.id}/counter`, nadia.token, { offerVersionId: n1.activeOffer!.id, terms: termsFor(nadia, { price: 75000 }), message: 'Sample counter: my standard rate includes one revision.' });

  // 2. Awaiting payment: Omar accepted.
  await accept(omar, await offer(omar));

  // 3. In progress: Layla, paid and started.
  const l1 = await accept(layla, await offer(layla));
  await pay(l1);
  await api.req('POST', `/v1/deals/${l1.id}/start`, layla.token);
  // Her first version missed the agreed tags and disclosure, so the automatic checks sent it back.
  await submit(layla, l1, 'Weekend brunch at Palm and Bean was amazng, the pancakes are a must');

  // 4. Waiting for business review: Sara (UGC-only).
  const s1 = await accept(sara, await offer(sara));
  await pay(s1);
  await submit(sara, s1);

  // 5. Completed: Layla, full lifecycle with creator-submitted stats.
  const l2 = await accept(layla, await offer(layla, { hashtags: ['dubaieats', 'brunch'] }));
  await pay(l2);
  let d = await submit(layla, l2, '#dubaieats #brunch Weekend brunch at @palmandbean #ad');
  d = await api.req<DealDetailDTO>('POST', `/v1/deals/${l2.id}/review`, biz.token, { decision: 'approve', submissionId: d.submissions[0]!.id, checklist: {} });
  const ev = await api.upload(layla.token, 'post_evidence', solidPng('#C96F4A', 60, 120), 'image/png', l2.id);
  d = await api.req<DealDetailDTO>('POST', `/v1/deals/${l2.id}/post-links`, layla.token, { url: 'https://instagram.com/p/sample-demo-post', platform: 'instagram', evidenceUploadIds: [ev] });
  await api.req('POST', `/v1/deals/${l2.id}/post-links/review`, biz.token, { postLinkId: d.postLinks[0]!.id, decision: 'confirm' });
  const mev = await api.upload(layla.token, 'metrics_evidence', solidPng('#C96F4A', 60, 120), 'image/png', l2.id);
  await api.req('POST', `/v1/deals/${l2.id}/metrics`, layla.token, { views: 9800, likes: 740, comments: 52, saves: 130, evidenceUploadIds: [mev] });
  const payout = await api.req<{ payoutId: string }>('POST', `/v1/admin/deals/${l2.id}/payout`, admin.accessToken, { reason: 'Sample deal: release conditions met', confirm: true });
  await api.req('POST', `/v1/admin/sandbox/payouts/${payout.payoutId}/settle`, admin.accessToken, { outcome: 'paid' });
  await api.req('POST', `/v1/deals/${l2.id}/rating`, biz.token, { stars: 5, comment: 'Sample rating.' });

  // 6. Disputed: Omar, content submitted then disputed by the business.
  const o2 = await accept(omar, await offer(omar, { deadlineDays: 10 }));
  await pay(o2);
  await submit(omar, o2);
  await api.req('POST', `/v1/deals/${o2.id}/disputes`, biz.token, { reason: 'content_not_as_agreed', description: 'Sample dispute: the video does not show the café as agreed in the brief.' });

  // 7 & 8. Approved UGC (Sara): one still in the one-day cash-out hold, one ready to cash out.
  for (const ready of [false, true]) {
    const s2 = await accept(sara, await offer(sara));
    await pay(s2);
    const sd = await submit(sara, s2);
    await api.req('POST', `/v1/deals/${s2.id}/review`, biz.token, { decision: 'approve', submissionId: sd.submissions[0]!.id, checklist: {} });
    if (ready) await sql.exec(`UPDATE deals SET payout_available_at = now() - interval '2 hours' WHERE id=$1`, [s2.id]);
  }

  // ---- flag everything as demo data ----
  await sql.exec(`UPDATE users SET is_demo=true WHERE email LIKE $1`, [`%@${DEMO_DOMAIN}`]);
  await sql.exec(`UPDATE business_profiles SET is_demo=true WHERE owner_user_id IN (SELECT id FROM users WHERE is_demo)`);
  await sql.exec(`UPDATE creator_profiles SET is_demo=true WHERE user_id IN (SELECT id FROM users WHERE is_demo)`);
  await sql.exec(`UPDATE deals SET is_demo=true WHERE business_id IN (SELECT id FROM business_profiles WHERE is_demo)`);

  await app.close();
  console.log(`
Demo data created (all records flagged as sample data).

  Business:  palmandbean@${DEMO_DOMAIN}
  Creators:  layla@, omar@, nadia@, sara@${DEMO_DOMAIN}
  Password:  ${demoPassword}

  Admin (local only):  ${adminEmail}
  Admin password:      ${adminPassword}
  Admin TOTP secret:   ${adminSecret}
  Authenticator URL:   ${otpauthUrl(adminSecret, adminEmail)}

These credentials exist only in this local database. Never seed production.
`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
