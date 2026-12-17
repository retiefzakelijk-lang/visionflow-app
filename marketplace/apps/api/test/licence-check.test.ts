import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { LegalProfileDTO } from '@cm/shared';
import { NoLicenceCheck, compareLicence, decideLicence, type LicenceCheckProvider, type LicenceLookupResult } from '../src/providers/licence-check';
import { call, createBusiness, expectOk, setupApp, submitBusinessLegal } from './helpers';

let app: FastifyInstance;
beforeAll(async () => {
  app = await setupApp();
});
afterAll(async () => app?.close());

const declared = { legalName: 'Palm and Bean Cafe LLC', licenceNumber: 'L-1', expiresOn: '2030-01-01' };
const good: LicenceLookupResult = { found: true, active: true, tradeName: 'PALM AND BEAN CAFE L.L.C', expiresOn: '2030-01-01' };

function fake(result: LicenceLookupResult | Error): LicenceCheckProvider {
  return { available: true, name: 'fake', lookup: async () => { if (result instanceof Error) throw result; return result; } };
}

describe('compareLicence', () => {
  it('accepts a full match, ignoring company suffixes and case', () => {
    expect(compareLicence(declared, good, '2026-12-17')).toEqual([]);
  });
  it('lists every difference', () => {
    expect(compareLicence(declared, { ...good, tradeName: 'Other Trading', expiresOn: '2029-01-01', active: false }, '2026-12-17').sort()).toEqual(['expiry_differs', 'licence_not_active', 'name_differs']);
    expect(compareLicence(declared, { found: false, active: false, tradeName: null, expiresOn: null })).toEqual(['licence_not_found']);
  });
});

describe('automatic licence verification', () => {
  const run = async (provider: LicenceCheckProvider, over: Record<string, unknown> = {}) => {
    const prev = app.ctx.licenceCheck;
    app.ctx.licenceCheck = provider;
    try {
      const business = await createBusiness(app, { legal: 'none' });
      const legal = await expectOk(submitBusinessLegal(app, business.token, over));
      const profile = await expectOk(call<LegalProfileDTO>(app, 'GET', '/v1/legal', business.token));
      return { legal, profile, business };
    } finally {
      app.ctx.licenceCheck = prev;
    }
  };

  it('verifies a business when the lookup matches every field', async () => {
    const lookupSeen: LicenceLookupResult[] = [];
    const found = { found: true, active: true, tradeName: 'AUTO MATCH L.L.C', expiresOn: '2031-05-05' };
    const { profile } = await run(
      { available: true, name: 'fake', lookup: async () => { lookupSeen.push(found); return found; } },
      { legalName: 'Auto Match LLC', licenceExpiresOn: '2031-05-05' },
    );
    expect(lookupSeen.length).toBe(1);
    expect(profile.status).toBe('verified');
    expect(await app.ctx.db.sql.maybe(`SELECT 1 FROM audit_logs WHERE action='business.auto_check.verified' AND actor_role='system'`)).toBeTruthy();
  });

  it('rejects clear failures with feedback, and the business can ask for a person to review', async () => {
    const { profile, business } = await run(fake({ ...good, tradeName: 'Someone Else Trading' }));
    expect(profile.status).toBe('rejected');
    expect(profile.reviewNote).toContain('does not match the name on the licence');
    const notFound = await run(fake({ found: false, active: false, tradeName: null, expiresOn: null }));
    expect(notFound.profile.status).toBe('rejected');
    expect(notFound.profile.reviewNote).toContain('could not find this licence number');
    const appeal = await expectOk(call<LegalProfileDTO>(app, 'POST', '/v1/legal/request-review', business.token, {}));
    expect(appeal.status).toBe('pending');
    // Nothing is left to review once it is pending, so a second request is refused.
    expect((await call(app, 'POST', '/v1/legal/request-review', business.token, {})).status).toBe(409);
  });

  it('sends what it cannot judge to staff: no coverage, a service error, or no service', async () => {
    for (const provider of [fake({ covered: false, found: false, active: false, tradeName: null, expiresOn: null }), fake(new Error('down')), new NoLicenceCheck()]) {
      const { profile } = await run(provider);
      expect(profile.status).toBe('pending');
    }
  });
});

describe('decideLicence', () => {
  it('approves, rejects or defers by rule', () => {
    expect(decideLicence([]).decision).toBe('approve');
    expect(decideLicence(['licence_expired', 'name_differs']).decision).toBe('reject');
    expect(decideLicence(['licence_expired', 'lookup_unavailable']).decision).toBe('staff');
  });
});
