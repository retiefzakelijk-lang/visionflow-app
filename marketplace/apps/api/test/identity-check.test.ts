import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { LegalProfileDTO } from '@cm/shared';
import { NoIdentityCheck, decideIdentity, type IdentityCheckProvider, type IdentityCheckResult } from '../src/providers/identity-check';
import { call, createAdmin, createCreator, expectOk, setupApp, submitCreatorLegal } from './helpers';

let app: FastifyInstance;
let admin: Awaited<ReturnType<typeof createAdmin>>;
beforeAll(async () => {
  app = await setupApp();
  admin = await createAdmin(app);
});
afterAll(async () => app?.close());

const declared = { legalName: 'Sara Al Mansoori', dateOfBirth: '1996-04-12', minimumAge: 18 };
const good: IdentityCheckResult = { readable: true, fullName: 'AL MANSOORI SARA', dateOfBirth: '1996-04-12', documentExpiresOn: '2031-01-01', tampered: false, livenessPassed: true, faceMatchScore: 0.93 };

describe('decideIdentity', () => {
  it('approves a clean match, ignoring name order and case', () => {
    expect(decideIdentity(declared, good, '2026-12-17').decision).toBe('approve');
  });
  it('rejects clear failures with feedback for each', () => {
    const r = decideIdentity(declared, { ...good, documentExpiresOn: '2020-01-01', dateOfBirth: '1990-01-01', livenessPassed: false }, '2026-12-17');
    expect(r.decision).toBe('reject');
    expect(r.feedback.length).toBe(3);
    expect(decideIdentity(declared, { ...good, readable: false }).feedback[0]).toContain('Retake');
    expect(decideIdentity(declared, { ...good, faceMatchScore: 0.3 }).decision).toBe('reject');
  });
  it('sends an uncertain face match, missing fields and uncovered documents to staff', () => {
    expect(decideIdentity(declared, { ...good, faceMatchScore: 0.7 }).decision).toBe('staff');
    expect(decideIdentity(declared, { ...good, fullName: null }).decision).toBe('staff');
    expect(decideIdentity(declared, { ...good, covered: false }).decision).toBe('staff');
  });
  it('rejects someone under the minimum age', () => {
    expect(decideIdentity(declared, { ...good, dateOfBirth: '1996-04-12' }, '2010-01-01').decision).toBe('reject');
  });
});

describe('automatic creator identity', () => {
  const submit = async (provider: IdentityCheckProvider, over: Record<string, unknown> = {}) => {
    const prev = app.ctx.identityCheck;
    app.ctx.identityCheck = provider;
    try {
      const creator = await createCreator(app, admin);
      await expectOk(submitCreatorLegal(app, creator.token, over));
      return { creator, profile: await expectOk(call<LegalProfileDTO>(app, 'GET', '/v1/legal', creator.token)) };
    } finally {
      app.ctx.identityCheck = prev;
    }
  };
  const fake = (r: IdentityCheckResult | Error): IdentityCheckProvider => ({ available: true, name: 'fake', check: async () => { if (r instanceof Error) throw r; return r; } });
  const own = { legalName: 'Sara Al Mansoori', dateOfBirth: '1996-04-12' };

  it('verifies on a match and rejects with feedback on a mismatch', async () => {
    expect((await submit(fake(good), own)).profile.status).toBe('verified');
    const bad = await submit(fake({ ...good, fullName: 'Someone Else' }), own);
    expect(bad.profile.status).toBe('rejected');
    expect(bad.profile.reviewNote).toContain('name you entered does not match');
    const appeal = await expectOk(call<LegalProfileDTO>(app, 'POST', '/v1/legal/request-review', bad.creator.token, {}));
    expect(appeal.status).toBe('pending');
  });

  it('leaves it to staff when the service is down or not connected', async () => {
    expect((await submit(fake(new Error('down')), own)).profile.status).toBe('pending');
    expect((await submit(new NoIdentityCheck(), own)).profile.status).toBe('pending');
  });

  it('accepts a verified UAE PASS account directly', async () => {
    const creator = await createCreator(app, admin);
    await app.ctx.db.sql.exec(`UPDATE users SET uaepass_uuid=$2, uaepass_user_type='SOP3' WHERE id=$1`, [creator.userId, `uuid-${creator.userId}`]);
    await expectOk(submitCreatorLegal(app, creator.token, { ...own, idType: 'uae_pass', idUploadId: null }));
    const profile = await expectOk(call<LegalProfileDTO>(app, 'GET', '/v1/legal', creator.token));
    expect(profile.status).toBe('verified');
  });
});
