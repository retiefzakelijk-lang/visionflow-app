import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { LegalProfileDTO } from '@cm/shared';
import { DiditClient, canonicalJson } from '../src/providers/didit';
import { call, createAdmin, createCreator, expectOk, register, setupApp, submitCreatorLegal } from './helpers';

let app: FastifyInstance;
let decision: Record<string, unknown>;
let admin: Awaited<ReturnType<typeof createAdmin>>;
const SECRET = 'whsec-test-1234';
beforeAll(async () => {
  app = await setupApp();
  admin = await createAdmin(app);
  const fake = (async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') return new Response(JSON.stringify({ session_id: `s-${Math.random().toString(36).slice(2)}`, url: 'https://verify.example/s' }), { status: 201 });
    void url;
    return new Response(JSON.stringify(decision), { status: 200 });
  }) as unknown as typeof fetch;
  (app.ctx as { didit: DiditClient | null }).didit = new DiditClient({ apiKey: 'key-test-123', workflowId: 'wf-12345678', webhookSecret: SECRET }, fake);
});
afterAll(async () => app?.close());

const good = (over: Record<string, unknown> = {}) => ({
  id_verifications: [{ status: 'Approved', full_name: 'Test Creator', date_of_birth: '1996-04-12', expiration_date: '2032-01-01', warnings: [] }],
  liveness_checks: [{ status: 'Approved', score: 95 }],
  face_matches: [{ status: 'Approved', score: 96 }],
  ...over,
});

async function startedCreator() {
  const u = await createCreator(app, admin, { legal: 'none' });
  await expectOk(submitCreatorLegal(app, u.token));
  const { url } = await expectOk(call<{ url: string }>(app, 'POST', '/v1/legal/identity-session', u.token, {}));
  const row = await app.ctx.db.sql.one<{ provider_session_id: string }>(`SELECT provider_session_id FROM identity_sessions ORDER BY created_at DESC LIMIT 1`);
  return { u, url, sessionId: row.provider_session_id };
}

async function hook(sessionId: string, status: string, over: { sign?: string; ts?: number; v2?: boolean } = {}) {
  const body = JSON.stringify({ session_id: sessionId, status });
  const ts = String(over.ts ?? Math.floor(Date.now() / 1000));
  const signature = over.sign ?? createHmac('sha256', SECRET).update(body).digest('hex');
  const sigHeaders: Record<string, string> = over.v2 ? { 'x-signature-v2': over.sign ?? createHmac('sha256', SECRET).update(canonicalJson(JSON.parse(body))).digest('hex') } : { 'x-signature': signature };
  const res = await app.inject({ method: 'POST', url: '/v1/webhooks/didit', payload: body, headers: { 'content-type': 'application/json', ...sigHeaders, 'x-timestamp': ts } });
  return { status: res.statusCode, body: res.json() as { result?: string; error?: { code: string } } };
}

describe('didit hosted ID check', () => {
  it('a matching check verifies the creator, once', async () => {
    decision = good();
    const { u, url, sessionId } = await startedCreator();
    expect(url).toContain('https://');
    expect((await hook(sessionId, 'Approved')).body.result).toBe('verified');
    const legal = await expectOk(call<LegalProfileDTO>(app, 'GET', '/v1/legal', u.token));
    expect(legal.status).toBe('verified');
    expect((await hook(sessionId, 'Approved')).body.result).toBe('ignored');
  });

  it('accepts a V2-signed webhook, and rejects a bad V2 signature', async () => {
    decision = good();
    const bad = await startedCreator();
    expect((await hook(bad.sessionId, 'Approved', { v2: true, sign: 'a'.repeat(64) })).status).toBe(401);
    const { sessionId } = await startedCreator();
    expect((await hook(sessionId, 'Approved', { v2: true })).body.result).toBe('verified');
  });

  it('a face mismatch rejects with feedback', async () => {
    decision = good({ face_matches: [{ status: 'Declined', score: 20 }] });
    const { u, sessionId } = await startedCreator();
    expect((await hook(sessionId, 'Declined')).body.result).toBe('rejected');
    const legal = await expectOk(call<LegalProfileDTO>(app, 'GET', '/v1/legal', u.token));
    expect(legal.status).toBe('rejected');
    expect(legal.reviewNote).toMatch(/face/i);
  });

  it('a different name rejects, and an unclear face score goes to staff', async () => {
    decision = good({ id_verifications: [{ status: 'Approved', full_name: 'Someone Else', date_of_birth: '1996-04-12', expiration_date: '2032-01-01', warnings: [] }] });
    const a = await startedCreator();
    expect((await hook(a.sessionId, 'Approved')).body.result).toBe('rejected');
    decision = good({ face_matches: [{ status: 'In Review', score: 70 }] });
    const b = await startedCreator();
    expect((await hook(b.sessionId, 'In Review')).body.result).toBe('staff');
    expect((await expectOk(call<LegalProfileDTO>(app, 'GET', '/v1/legal', b.u.token))).status).toBe('pending');
  });

  it('refuses a bad or stale signature and changes nothing', async () => {
    decision = good();
    const { u, sessionId } = await startedCreator();
    expect((await hook(sessionId, 'Approved', { sign: 'a'.repeat(64) })).status).toBe(401);
    expect((await hook(sessionId, 'Approved', { ts: Math.floor(Date.now() / 1000) - 900 })).status).toBe(401);
    expect((await expectOk(call<LegalProfileDTO>(app, 'GET', '/v1/legal', u.token))).status).toBe('pending');
  });

  it('needs legal details first and a creator account', async () => {
    const fresh = await createCreator(app, admin, { legal: 'none' });
    expect((await call<{ error: { code: string } }>(app, 'POST', '/v1/legal/identity-session', fresh.token, {})).body.error.code).toBe('LEGAL_DETAILS_FIRST');
    const biz = await register(app, 'business');
    expect((await call(app, 'POST', '/v1/legal/identity-session', biz.token, {})).status).toBe(403);
  });
});
