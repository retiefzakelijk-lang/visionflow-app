import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { TwilioPhoneProvider } from '../src/providers/phone';
import { setupApp } from './helpers';

let app: FastifyInstance;
beforeAll(async () => {
  app = await setupApp();
});
afterAll(async () => app?.close());

const opts = { accountSid: 'AC1234567890', authToken: 'token-test-1234', smsFrom: '+15550001111', whatsappFrom: '+15550002222', whatsappContentSid: 'HX123456', env: 'production' };

describe('twilio phone provider', () => {
  it('sends text and WhatsApp with basic auth, a template for WhatsApp, and a redacted record', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response('{}', { status: 201 });
    }) as unknown as typeof fetch;
    const p = new TwilioPhoneProvider(app.ctx.db.sql, opts, fake);
    expect(p.channels).toEqual(['sms', 'whatsapp']);
    await p.send({ to: '+971501234567', channel: 'sms', template: 'verify_phone', body: 'Your verification code is 123456.', code: '123456' });
    await p.send({ to: '+971501234567', channel: 'whatsapp', template: 'verify_phone', body: 'Your verification code is 123456.', code: '123456' });
    const sms = String(calls[0]!.init.body);
    const wa = String(calls[1]!.init.body);
    expect(sms).toContain('Body=Your+verification+code');
    expect(wa).toContain('whatsapp%3A%2B971501234567');
    expect(wa).toContain('ContentSid=HX123456');
    expect(wa).not.toContain('Body=');
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe(`Basic ${Buffer.from('AC1234567890:token-test-1234').toString('base64')}`);
    const stored = await app.ctx.db.sql.one<{ body: string }>(`SELECT body FROM outbound_messages WHERE channel='sms' ORDER BY created_at DESC LIMIT 1`);
    expect(stored.body).toBe('[redacted]');
  });

  it('offers only configured channels and hides provider errors', async () => {
    const fail = (async () => new Response('account suspended detail', { status: 401 })) as unknown as typeof fetch;
    const p = new TwilioPhoneProvider(app.ctx.db.sql, { ...opts, whatsappFrom: undefined }, fail);
    expect(p.channels).toEqual(['sms']);
    const err = await p.send({ to: '+971501234567', channel: 'sms', template: 'verify_phone', body: 'x' }).catch((e) => e as Error);
    expect((err as { code?: string }).code).toBe('PHONE_FAILED');
    expect(String((err as Error).message)).not.toContain('suspended');
    const row = await app.ctx.db.sql.one<{ status: string }>(`SELECT status FROM outbound_messages WHERE channel='sms' ORDER BY created_at DESC LIMIT 1`);
    expect(row.status).toBe('failed');
  });
});
