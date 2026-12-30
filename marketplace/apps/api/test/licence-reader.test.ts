import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { ClaudeLicenceReader, compareDocument, type LicenceRead } from '../src/providers/licence-reader';
import { createBusiness, expectOk, setupApp, submitBusinessLegal } from './helpers';

let app: FastifyInstance;
beforeAll(async () => {
  app = await setupApp();
});
afterAll(async () => app?.close());

const future = new Date(Date.now() + 200 * 86400_000).toISOString().slice(0, 10);
const declared = { legalName: 'Test Trading LLC', licenceNumber: 'TL-1234', expiresOn: future };
const read = (o: Partial<LicenceRead> = {}): LicenceRead => ({ readable: true, tradeName: 'TEST TRADING L.L.C', licenceNumber: 'TL 1234', expiresOn: future, authority: 'DET', ...o });

describe('licence file reading', () => {
  it('compares the file with the typed details', () => {
    expect(compareDocument(declared, read()).issues).toEqual([]);
    expect(compareDocument(declared, read({ licenceNumber: 'XX-999' })).issues).toEqual(['number_differs']);
    expect(compareDocument(declared, read({ tradeName: 'Other Co' })).issues).toEqual(['name_differs']);
    expect(compareDocument(declared, read({ expiresOn: '2020-01-01' })).issues).toEqual(['licence_expired']);
    expect(compareDocument(declared, read({ readable: false })).issues).toEqual(['unreadable']);
  });

  it('sends the file to the reader with the key in a header only and parses the answer', async () => {
    let init: RequestInit | undefined;
    const fake = (async (_u: string, i: RequestInit) => {
      init = i;
      return new Response(JSON.stringify({ content: [{ type: 'text', text: '{"readable":true,"tradeName":"A","licenceNumber":"1","expiresOn":"2030-01-01","authority":"DET"}' }] }));
    }) as unknown as typeof fetch;
    const r = await new ClaudeLicenceReader('sk-test-1234567890', fake).read({ bytes: Buffer.from('x'), mime: 'application/pdf' });
    expect(r.tradeName).toBe('A');
    expect((init!.headers as Record<string, string>)['x-api-key']).toBe('sk-test-1234567890');
    expect(String(init!.body)).not.toContain('sk-test');
  });

  it('refuses an answer that is cut off, oversized, has extra keys, a fake date or control characters', async () => {
    const reply = (text: string, stop = 'end_turn') =>
      (async () => new Response(JSON.stringify({ stop_reason: stop, content: [{ type: 'text', text }] }))) as unknown as typeof fetch;
    const file = { bytes: Buffer.from('x'), mime: 'image/png' };
    const base = { readable: true, tradeName: 'A', licenceNumber: '1', expiresOn: '2030-01-01', authority: 'DET' };
    const run = (o: object, stop?: string) => new ClaudeLicenceReader('sk-test-1234567890', reply(JSON.stringify({ ...base, ...o }), stop)).read(file);
    await expect(run({})).resolves.toMatchObject({ tradeName: 'A' });
    await expect(run({}, 'max_tokens')).rejects.toThrow(/did not finish/);
    await expect(run({}, 'refusal')).rejects.toThrow(/did not finish/);
    await expect(run({ tradeName: 'x'.repeat(201) })).rejects.toThrow();
    await expect(run({ licenceNumber: 'AB\u0000CD' })).rejects.toThrow();
    await expect(run({ expiresOn: '2030-02-31' })).rejects.toThrow();
    await expect(run({ approved: true })).rejects.toThrow();
  });

  it('rejects a business whose file disagrees, and sends a matching file to staff', async () => {
    const ctx = app.ctx as { licenceReader: unknown };
    ctx.licenceReader = { configured: true, read: async () => read({ licenceNumber: 'WRONG-1' }) };
    const bad = await createBusiness(app, { legal: 'none' });
    const rejected = await expectOk(submitBusinessLegal(app, bad.token, { tradeLicenceNumber: 'TL-1234', legalName: 'Test Trading LLC' }));
    expect(rejected.status).toBe('rejected');
    expect(rejected.reviewNote).toMatch(/number/i);

    ctx.licenceReader = { configured: true, read: async () => read() };
    const ok = await createBusiness(app, { legal: 'none' });
    const pending = await expectOk(submitBusinessLegal(app, ok.token, { tradeLicenceNumber: 'TL-1234', legalName: 'Test Trading LLC', licenceExpiresOn: future }));
    expect(pending.status).toBe('verified');
    // With the switch off, the same matching file waits for staff.
    await app.ctx.db.sql.exec(`INSERT INTO platform_settings (key, value) SELECT 'compliance', value || '{"autoApproveLicenceFromFile":false}' FROM (SELECT '{}'::jsonb AS value) x ON CONFLICT (key) DO UPDATE SET value = platform_settings.value || '{"autoApproveLicenceFromFile":false}'`);
    const waiting = await createBusiness(app, { legal: 'none' });
    const held = await expectOk(submitBusinessLegal(app, waiting.token, { tradeLicenceNumber: 'TL-1234', legalName: 'Test Trading LLC', licenceExpiresOn: future }));
    expect(held.status).toBe('pending');
    await app.ctx.db.sql.exec(`UPDATE platform_settings SET value = value || '{"autoApproveLicenceFromFile":true}' WHERE key='compliance'`);
    ctx.licenceReader = null;
  });
});
