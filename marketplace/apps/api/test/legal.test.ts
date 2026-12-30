import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { AuthSession, DealDetailDTO, LegalProfileDTO } from '@cm/shared';
import { UaePassOAuth, type UaePassProfile, type UaePassProvider } from '../src/providers/uaepass';
import {
  MP4, agreedDeal, call, createAdmin, createBusiness, createCreator, expectOk, payDeal, register, setupApp, terms, submitBusinessLegal, submitCreatorLegal, upload,
} from './helpers';

let app: FastifyInstance;
let admin: Awaited<ReturnType<typeof createAdmin>>;
beforeAll(async () => {
  app = await setupApp();
  admin = await createAdmin(app);
});
afterAll(async () => app?.close());

type Err = { error: { code: string; message: string; fields?: Record<string, string> } };

describe('business legal details', () => {
  it('a business without a trade licence cannot send offers', async () => {
    const business = await createBusiness(app, { legal: 'none' });
    const creator = await createCreator(app, admin);
    const res = await call<Err>(app, 'POST', '/v1/offers', business.token, { creatorId: creator.creatorId, terms: terms() });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('LICENCE_REQUIRED');
  });

  it('a business cannot pay until staff verify its trade licence', async () => {
    const business = await createBusiness(app, { legal: 'none' });
    const creator = await createCreator(app, admin);
    // The offer gate is covered separately; switch it off to reach the payment gate.
    const setCompliance = (v: Record<string, unknown>) => app.ctx.db.sql.exec(`UPDATE platform_settings SET value = value || $1::jsonb WHERE key='compliance'`, [JSON.stringify(v)]);
    await setCompliance({ requireLicenceBeforeOffers: false });
    const deal = await agreedDeal(app, business, creator);
    await setCompliance({ requireLicenceBeforeOffers: true });
    const pay = () => call<Err>(app, 'POST', `/v1/deals/${deal.id}/checkout`, business.token, { expectedTotal: 120000, agreeToTerms: true, idempotencyKey: crypto.randomUUID() });

    let legal = await expectOk(call<LegalProfileDTO>(app, 'GET', '/v1/legal', business.token));
    expect(legal.status).toBe('not_submitted');
    expect(legal.blocks.length).toBe(1);
    expect((await pay()).body.error.code).toBe('BUSINESS_VERIFICATION_REQUIRED');

    // Staff cannot mark a business verified with no licence on file.
    const early = await call<Err>(app, 'POST', `/v1/admin/businesses/${business.businessId}/review`, admin.token, { decision: 'approve' });
    expect(early.body.error.code).toBe('LEGAL_DETAILS_MISSING');

    legal = await expectOk(submitBusinessLegal(app, business.token));
    expect(legal.status).toBe('pending');
    expect(legal.documents.map((d) => d.kind)).toEqual(['trade_licence']);
    expect((await pay()).body.error.code).toBe('BUSINESS_VERIFICATION_PENDING');

    const queue = await expectOk(call<{ items: { type: string; id: string; legal: { documents: { id: string }[] } }[] }>(app, 'GET', '/v1/admin/queues/legal', admin.token));
    const doc = queue.items.find((i) => i.id === business.businessId)!.legal.documents[0]!;
    // Documents open through a short-lived link, and each view is audited.
    const opened = await expectOk(call<{ url: string }>(app, 'POST', `/v1/admin/verification-documents/${doc.id}/open`, admin.token, {}));
    expect(opened.url).toContain('sig=');
    expect(await app.ctx.db.sql.maybe(`SELECT 1 FROM audit_logs WHERE action='verification_document.viewed' AND subject_id=$1`, [doc.id])).toBeTruthy();
    expect((await call(app, 'POST', `/v1/admin/verification-documents/${doc.id}/open`, business.token, {})).status).toBe(403);

    await expectOk(call(app, 'POST', `/v1/admin/businesses/${business.businessId}/review`, admin.token, { decision: 'approve' }));
    legal = await expectOk(call<LegalProfileDTO>(app, 'GET', '/v1/legal', business.token));
    expect(legal.status).toBe('verified');
    expect(legal.blocks).toEqual([]);
    await payDeal(app, business, deal.id);

    // Editing the details sends the business back to review.
    legal = await expectOk(submitBusinessLegal(app, business.token, { legalName: 'Renamed Trading LLC' }));
    expect(legal.status).toBe('pending');
  });

  it('rejects an expired licence, a malformed TRN, a TRN without a certificate, and other users’ files', async () => {
    const business = await createBusiness(app, { legal: 'none' });
    const expired = await submitBusinessLegal(app, business.token, { licenceExpiresOn: '2020-01-01' });
    expect(expired.status).toBe(400);
    expect((expired.body as unknown as Err).error.fields!.licenceExpiresOn).toBeTruthy();
    expect((await submitBusinessLegal(app, business.token, { trn: '123' })).status).toBe(400);
    expect((await submitBusinessLegal(app, business.token, { trn: '100123456700003' })).status).toBe(400);

    const other = await register(app, 'business');
    const foreign = await upload(app, other.token, 'verification_document');
    expect((await submitBusinessLegal(app, business.token, { licenceUploadId: foreign.uploadId })).status).toBeGreaterThanOrEqual(400);

    // A creator cannot use the business endpoint, and staff queues are closed to users.
    const creator = await register(app, 'creator');
    expect((await call(app, 'PUT', '/v1/business/legal', creator.token, {})).status).toBe(403);
    expect((await call(app, 'GET', '/v1/admin/queues/legal', business.token)).status).toBe(403);
  });
});

describe('creator identity', () => {
  it('under-age creators are refused and payouts wait for a staff identity decision', async () => {
    const business = await createBusiness(app);
    const creator = await createCreator(app, admin, { legal: 'none', deliveryMode: 'ugc_only' });

    const young = new Date(Date.now() - 17 * 365.25 * 86400_000).toISOString().slice(0, 10);
    const minor = await submitCreatorLegal(app, creator.token, { dateOfBirth: young });
    expect(minor.status).toBe(400);
    expect((minor.body as unknown as Err).error.fields!.dateOfBirth).toContain('18');
    expect((await submitCreatorLegal(app, creator.token, { idUploadId: null })).status).toBe(400);
    // UAE PASS as proof of identity needs a verified linked account.
    expect((await submitCreatorLegal(app, creator.token, { idType: 'uae_pass', idUploadId: null })).status).toBe(400);

    const deal = await agreedDeal(app, business, creator, { deliveryMode: 'ugc_only' });
    await payDeal(app, business, deal.id);
    const f = await upload(app, creator.token, 'content', { mime: 'video/mp4', bytes: MP4, dealId: deal.id });
    const sub = await expectOk(call<DealDetailDTO>(app, 'POST', `/v1/deals/${deal.id}/submissions`, creator.token, { uploadIds: [f.uploadId], platform: 'instagram', caption: 'New menu @palmandbean #dubaieats #ad' }));
    await expectOk(call(app, 'POST', `/v1/deals/${deal.id}/review`, business.token, { decision: 'approve', submissionId: sub.submissions[0]!.id }));
    await app.ctx.db.sql.exec(`UPDATE deals SET payout_available_at = now() - interval '1 minute' WHERE id=$1`, [deal.id]);

    const cash = () => call<Err>(app, 'POST', `/v1/deals/${deal.id}/cash-out`, creator.token, {});
    expect((await cash()).body.error.code).toBe('IDENTITY_VERIFICATION_REQUIRED');
    const legal = await expectOk(submitCreatorLegal(app, creator.token));
    expect(legal.status).toBe('pending');
    expect((await cash()).body.error.code).toBe('IDENTITY_VERIFICATION_PENDING');

    const noReason = await call<Err>(app, 'POST', `/v1/admin/creators/${creator.creatorId}/identity-review`, admin.token, { decision: 'reject' });
    expect(noReason.status).toBe(400);
    await expectOk(call(app, 'POST', `/v1/admin/creators/${creator.creatorId}/identity-review`, admin.token, { decision: 'approve' }));
    const audit = await app.ctx.db.sql.maybe(`SELECT 1 FROM audit_logs WHERE action='creator.identity.approve' AND subject_id=$1`, [creator.creatorId]);
    expect(audit).toBeTruthy();
    expect((await cash()).status).toBe(200);
  });
});

describe('UAE PASS', () => {
  class FakeUaePass implements UaePassProvider {
    readonly available = true;
    readonly environment = 'staging' as const;
    profiles = new Map<string, UaePassProfile>();
    authorizeUrl(state: string) {
      return `https://stg-id.uaepass.ae/idshub/authorize?state=${state}`;
    }
    async exchange(code: string) {
      const p = this.profiles.get(code);
      if (!p) throw new Error('bad code');
      return p;
    }
  }
  const stateOf = (url: string) => new URL(url).searchParams.get('state')!;
  const callback = async (query: string) => {
    const res = await app.inject({ method: 'GET', url: `/v1/auth/uaepass/callback?${query}` });
    expect(res.statusCode).toBe(302);
    return new URL(res.headers.location as string).searchParams;
  };

  it('is off by default and says so', async () => {
    const cfg = await expectOk(call<{ available: boolean }>(app, 'GET', '/v1/auth/uaepass/config'));
    expect(cfg.available).toBe(false);
    const r = await call<Err>(app, 'POST', '/v1/auth/uaepass/start', undefined, { purpose: 'sign_in' });
    expect(r.body.error.code).toBe('UAEPASS_NOT_AVAILABLE');
  });

  it('links to a signed-in account, then signs in; never by email, never twice, never replayed', async () => {
    const fake = new FakeUaePass();
    const original = app.ctx.uaePass;
    app.ctx.uaePass = fake;
    try {
      const creator = await createCreator(app, admin, { legal: 'none' });
      fake.profiles.set('code-a', { uuid: 'uuid-a', userType: 'SOP2', fullName: 'Verified Person', email: creator.email });

      // Sign-in before linking: refused even though the email matches an account.
      let start = await expectOk(call<{ url: string; verifier: string }>(app, 'POST', '/v1/auth/uaepass/start', undefined, { purpose: 'sign_in' }));
      expect((await callback(`code=code-a&state=${stateOf(start.url)}`)).get('error')).toBe('UAEPASS_NOT_LINKED');

      // Linking needs a signed-in user.
      expect((await call(app, 'POST', '/v1/auth/uaepass/start', undefined, { purpose: 'link' })).status).toBe(401);
      start = await expectOk(call<{ url: string; verifier: string }>(app, 'POST', '/v1/auth/uaepass/start', creator.token, { purpose: 'link' }));
      const state = stateOf(start.url);
      let back = await callback(`code=code-a&state=${state}`);
      expect(back.get('purpose')).toBe('link');
      // The same state cannot be used again.
      expect((await callback(`code=code-a&state=${state}`)).get('error')).toBe('UAEPASS_STATE_INVALID');
      // Nothing is linked by the redirect alone: the account is untouched until the app finishes.
      expect((await expectOk(call<LegalProfileDTO>(app, 'GET', '/v1/legal', creator.token))).uaePass.linked).toBe(false);
      // The ticket without the verifier from the start is refused, and is burned by the attempt.
      expect((await call(app, 'POST', '/v1/auth/uaepass/complete', creator.token, { ticket: back.get('ticket'), verifier: 'not-the-right-verifier' })).status).toBe(400);
      expect((await call(app, 'POST', '/v1/auth/uaepass/complete', creator.token, { ticket: back.get('ticket'), verifier: start.verifier })).status).toBe(400);
      // Another user cannot finish someone else's link, even holding the ticket and verifier.
      const stranger = await register(app, 'creator');
      start = await expectOk(call<{ url: string; verifier: string }>(app, 'POST', '/v1/auth/uaepass/start', creator.token, { purpose: 'link' }));
      back = await callback(`code=code-a&state=${stateOf(start.url)}`);
      expect((await call(app, 'POST', '/v1/auth/uaepass/complete', stranger.token, { ticket: back.get('ticket'), verifier: start.verifier })).status).toBe(403);
      expect((await expectOk(call<LegalProfileDTO>(app, 'GET', '/v1/legal', stranger.token))).uaePass.linked).toBe(false);
      // The creator finishes their own flow.
      start = await expectOk(call<{ url: string; verifier: string }>(app, 'POST', '/v1/auth/uaepass/start', creator.token, { purpose: 'link' }));
      back = await callback(`code=code-a&state=${stateOf(start.url)}`);
      await expectOk(call(app, 'POST', '/v1/auth/uaepass/complete', creator.token, { ticket: back.get('ticket'), verifier: start.verifier }));

      const legal = await expectOk(call<LegalProfileDTO>(app, 'GET', '/v1/legal', creator.token));
      expect(legal.uaePass).toMatchObject({ available: true, linked: true, level: 'SOP2', verified: true });
      // A verified UAE PASS account can stand in for the ID upload.
      expect((await submitCreatorLegal(app, creator.token, { idType: 'uae_pass', idUploadId: null })).status).toBe(200);

      // The same UAE PASS account cannot be linked to a second user.
      start = await expectOk(call<{ url: string; verifier: string }>(app, 'POST', '/v1/auth/uaepass/start', stranger.token, { purpose: 'link' }));
      expect((await callback(`code=code-a&state=${stateOf(start.url)}`)).get('error')).toBe('UAEPASS_ALREADY_LINKED');

      // Sign-in now works, with a one-time ticket.
      start = await expectOk(call<{ url: string; verifier: string }>(app, 'POST', '/v1/auth/uaepass/start', undefined, { purpose: 'sign_in' }));
      back = await callback(`code=code-a&state=${stateOf(start.url)}`);
      // A sign-in ticket alone (for example one sent to a victim, or intercepted) gives no session.
      expect((await call(app, 'POST', '/v1/auth/uaepass/complete', undefined, { ticket: back.get('ticket') })).status).toBe(400);
      start = await expectOk(call<{ url: string; verifier: string }>(app, 'POST', '/v1/auth/uaepass/start', undefined, { purpose: 'sign_in' }));
      back = await callback(`code=code-a&state=${stateOf(start.url)}`);
      const done = await expectOk(call<{ session: AuthSession }>(app, 'POST', '/v1/auth/uaepass/complete', undefined, { ticket: back.get('ticket'), verifier: start.verifier }));
      expect(done.session.user.email).toBe(creator.email);
      expect((await call(app, 'POST', '/v1/auth/uaepass/complete', undefined, { ticket: back.get('ticket'), verifier: start.verifier })).status).toBe(400);

      // A failed exchange and a cancelled redirect give no ticket.
      start = await expectOk(call<{ url: string; verifier: string }>(app, 'POST', '/v1/auth/uaepass/start', undefined, { purpose: 'sign_in' }));
      expect((await callback(`code=wrong&state=${stateOf(start.url)}`)).get('error')).toBe('UAEPASS_FAILED');
      expect((await callback(`code=code-a&state=made-up`)).get('error')).toBe('UAEPASS_STATE_INVALID');

      // The Emirates ID number is never stored.
      const row = await app.ctx.db.sql.one<Record<string, unknown>>(`SELECT * FROM users WHERE uaepass_uuid='uuid-a'`);
      expect(Object.keys(row).some((k) => k.includes('idn'))).toBe(false);
    } finally {
      app.ctx.uaePass = original;
    }
  });

  it('adapter builds the authorize URL and reads the profile without keeping the Emirates ID number', async () => {
    const calls: string[] = [];
    const p = new UaePassOAuth('staging', 'client', 'secret', 'https://api.example.com/v1/auth/uaepass/callback', async (url) => {
      calls.push(url);
      return url.endsWith('/token')
        ? { ok: true, status: 200, json: async () => ({ access_token: 'tok' }) }
        : { ok: true, status: 200, json: async () => ({ uuid: 'u1', userType: 'SOP3', fullnameEN: 'A Person', idn: '784000000000000', email: 'a@example.com' }) };
    });
    const url = new URL(p.authorizeUrl('st', 'app'));
    expect(url.origin).toBe('https://stg-id.uaepass.ae');
    expect(url.searchParams.get('scope')).toBe('urn:uae:digitalid:profile:general');
    expect(url.searchParams.get('acr_values')).toContain('mobileondevice');
    const profile = await p.exchange('c');
    expect(profile).toEqual({ uuid: 'u1', userType: 'SOP3', fullName: 'A Person', email: 'a@example.com' });
    expect(calls).toEqual(['https://stg-id.uaepass.ae/idshub/token', 'https://stg-id.uaepass.ae/idshub/userinfo']);
  });

  it('adapter bounds every provider call with a timeout signal and fails when the provider hangs', async () => {
    const signals: Array<AbortSignal | undefined> = [];
    const ok = new UaePassOAuth('staging', 'client', 'secret', 'https://api.example.com/cb', async (url, init) => {
      signals.push(init?.signal);
      return url.endsWith('/token')
        ? { ok: true, status: 200, json: async () => ({ access_token: 'tok' }) }
        : { ok: true, status: 200, json: async () => ({ uuid: 'u1', userType: 'SOP2' }) };
    });
    await ok.exchange('c');
    expect(signals).toHaveLength(2);
    expect(signals.every((s) => s instanceof AbortSignal)).toBe(true);
    // A provider that never answers: the signal aborts the call and the exchange rejects.
    const hung = new UaePassOAuth('staging', 'client', 'secret', 'https://api.example.com/cb', (_url, init) =>
      new Promise((_res, rej) => {
        if (init?.signal?.aborted) rej(new Error('aborted'));
        else init?.signal?.addEventListener('abort', () => rej(new Error('aborted')));
      }));
    const spy = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => AbortSignal.abort());
    try {
      await expect(hung.exchange('c')).rejects.toThrow();
    } finally {
      spy.mockRestore();
    }
  });
});

describe('required details', () => {
  it('refuses a business submission without the licence file or other required fields', async () => {
    const business = await createBusiness(app, { legal: 'none' });
    const base = {
      legalName: 'Test Trading LLC', tradeLicenceNumber: 'TL-1234', licenceAuthority: 'DET',
      licenceExpiresOn: new Date(Date.now() + 200 * 86400_000).toISOString().slice(0, 10), signatoryName: 'Test Owner',
    };
    const noFile = await call<Err>(app, 'PUT', '/v1/business/legal', business.token, base);
    expect(noFile.status).toBe(400);
    expect(noFile.body.error.fields?.licenceUploadId).toBeTruthy();
    const licence = await upload(app, business.token, 'verification_document');
    const noNumber = await call<Err>(app, 'PUT', '/v1/business/legal', business.token, { ...base, tradeLicenceNumber: '', licenceUploadId: licence.uploadId });
    expect(noNumber.status).toBe(400);
    expect(noNumber.body.error.fields?.tradeLicenceNumber).toBeTruthy();
    const legal = await expectOk(call<LegalProfileDTO>(app, 'GET', '/v1/legal', business.token));
    expect(legal.status).toBe('not_submitted');
  });
});
