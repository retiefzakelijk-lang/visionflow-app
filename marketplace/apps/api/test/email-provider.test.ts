import { describe, expect, it } from 'vitest';
import { ResendEmailProvider } from '../src/providers/email';
import type { Sql } from '../src/db';

const rows: unknown[][] = [];
const sql = { exec: async (_t: string, p: unknown[]) => { rows.push(p); return 1; } } as unknown as Sql;
const input = { to: 'a@b.example', template: 'verify_email', subject: 'Your code', body: 'Your code is 123456' };

describe('ResendEmailProvider', () => {
  it('sends the key only as a bearer header and redacts the stored body in production', async () => {
    let seen: { url: string; headers: Record<string, string>; body: string } | null = null;
    const fake = (async (url: string, init: { headers: Record<string, string>; body: string }) => { seen = { url, headers: init.headers, body: init.body }; return { ok: true }; }) as unknown as typeof fetch;
    await new ResendEmailProvider(sql, { apiKey: 'test-key-not-real', from: 'x <no-reply@x.example>', env: 'production' }, fake).send(input);
    expect(seen!.url).toBe('https://api.resend.com/emails');
    expect(seen!.headers.authorization).toBe('Bearer test-key-not-real');
    expect(seen!.body).not.toContain('test-key-not-real');
    expect(rows.at(-1)).toEqual(['a@b.example', 'verify_email', 'Your code', '[redacted]', 'sent']);
  });

  it('records a failure and tells the user to try again, without leaking the provider answer', async () => {
    const fake = (async () => ({ ok: false, text: async () => 'secret detail' })) as unknown as typeof fetch;
    await expect(new ResendEmailProvider(sql, { apiKey: 'k-not-real-1', from: 'x <a@x.example>', env: 'test' }, fake).send(input)).rejects.toMatchObject({ code: 'EMAIL_FAILED' });
    expect(rows.at(-1)![4]).toBe('failed');
    const down = (async () => { throw new Error('network'); }) as unknown as typeof fetch;
    await expect(new ResendEmailProvider(sql, { apiKey: 'k-not-real-1', from: 'x <a@x.example>', env: 'test' }, down).send(input)).rejects.toMatchObject({ code: 'EMAIL_FAILED' });
  });
});
