import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { DiditClient, canonicalJson, mapDiditDecision } from '../src/providers/didit';

const cfg = { apiKey: 'k-test', workflowId: 'w-1', webhookSecret: 's-test' };

describe('didit', () => {
  it('maps a decision and rescales the face score', () => {
    const r = mapDiditDecision({
      id_verifications: [{ status: 'Approved', full_name: 'A B', date_of_birth: '1990-01-01', expiration_date: '2030-01-01', warnings: [] }],
      liveness_checks: [{ status: 'Approved', score: 90 }],
      face_matches: [{ status: 'Approved', score: 91.5 }],
    });
    expect(r).toMatchObject({ readable: true, tampered: false, livenessPassed: true, fullName: 'A B' });
    expect(r.faceMatchScore).toBeCloseTo(0.915);
  });
  it('flags a forged document and a missing liveness block', () => {
    const r = mapDiditDecision({ id_verifications: [{ warnings: [{ short_description: 'Possible forged document' }] }] });
    expect(r.tampered).toBe(true);
    expect(r.livenessPassed).toBe(false);
    expect(r.faceMatchScore).toBeNull();
  });
  it('accepts only a correct, fresh webhook signature', () => {
    const c = new DiditClient(cfg, (async () => new Response('{}')) as typeof fetch);
    const body = '{"session_id":"x","status":"Approved"}';
    const sig = createHmac('sha256', 's-test').update(body).digest('hex');
    const now = 1_800_000_000_000;
    const ts = String(now / 1000);
    expect(c.verifyWebhook(body, { signature: sig, timestamp: ts }, now)).toBe(true);
    expect(c.verifyWebhook(body + ' ', { signature: sig, timestamp: ts }, now)).toBe(false);
    expect(c.verifyWebhook(body, { signature: sig, timestamp: String(now / 1000 - 400) }, now)).toBe(false);
    expect(c.verifyWebhook(body, { timestamp: ts }, now)).toBe(false);
  });
  it('accepts the previous secret only while one is configured', () => {
    const body = '{"session_id":"s1"}';
    const now = Date.now();
    const ts = String(Math.floor(now / 1000));
    const oldSig = createHmac('sha256', 'old-secret').update(body).digest('hex');
    const noOld = new DiditClient(cfg, (async () => new Response('{}')) as typeof fetch);
    const withOld = new DiditClient({ ...cfg, previousWebhookSecret: 'old-secret' }, (async () => new Response('{}')) as typeof fetch);
    expect(noOld.verifyWebhook(body, { signature: oldSig, timestamp: ts }, now)).toBe(false);
    expect(withOld.verifyWebhook(body, { signature: oldSig, timestamp: ts }, now)).toBe(true);
    const newSig = createHmac('sha256', cfg.webhookSecret).update(body).digest('hex');
    expect(withOld.verifyWebhook(body, { signature: newSig, timestamp: ts }, now)).toBe(true);
    const otherSig = createHmac('sha256', 'third-secret').update(body).digest('hex');
    expect(withOld.verifyWebhook(body, { signature: otherSig, timestamp: ts }, now)).toBe(false);
  });
  it('accepts X-Signature-V2 when a proxy re-encoded the body, and rejects a tampered one', () => {
    const c = new DiditClient({ ...cfg, previousWebhookSecret: 'old-secret' }, (async () => new Response('{}')) as typeof fetch);
    const now = Date.now();
    const ts = String(Math.floor(now / 1000));
    const original = '{"status":"Approved","session_id":"x","name":"Zo\u00eb","list":[{"b":1,"a":2}]}';
    const canonical = canonicalJson(JSON.parse(original));
    expect(canonical).toBe('{"list":[{"a":2,"b":1}],"name":"Zoë","session_id":"x","status":"Approved"}');
    const v2 = createHmac('sha256', 's-test').update(canonical).digest('hex');
    const reEncoded = JSON.stringify(JSON.parse(original), null, 1);
    expect(c.verifyWebhook(reEncoded, { signatureV2: v2, timestamp: ts }, now)).toBe(true);
    const oldV2 = createHmac('sha256', 'old-secret').update(canonical).digest('hex');
    expect(c.verifyWebhook(reEncoded, { signatureV2: oldV2, timestamp: ts }, now)).toBe(true);
    // negative cases: changed content, stale timestamp, wrong secret, not JSON
    const tampered = reEncoded.replace('Approved', 'Declined');
    expect(c.verifyWebhook(tampered, { signatureV2: v2, timestamp: ts }, now)).toBe(false);
    expect(c.verifyWebhook(reEncoded, { signatureV2: v2, timestamp: String(now / 1000 - 400) }, now)).toBe(false);
    const other = createHmac('sha256', 'third').update(canonical).digest('hex');
    expect(c.verifyWebhook(reEncoded, { signatureV2: other, timestamp: ts }, now)).toBe(false);
    expect(c.verifyWebhook('not json', { signatureV2: v2, timestamp: ts }, now)).toBe(false);
  });
  it('sends the key only as a header and hides provider errors', async () => {
    let seen: RequestInit | undefined;
    const c = new DiditClient(cfg, (async (_u: unknown, init?: RequestInit) => {
      seen = init;
      return new Response('secret provider detail', { status: 500 });
    }) as typeof fetch);
    await expect(c.createSession({ userId: 'u', callbackUrl: 'https://x.test/cb' })).rejects.toMatchObject({ code: 'ID_CHECK_FAILED' });
    expect((seen?.headers as Record<string, string>)['x-api-key']).toBe('k-test');
    expect(String(seen?.body)).not.toContain('k-test');
  });
});
