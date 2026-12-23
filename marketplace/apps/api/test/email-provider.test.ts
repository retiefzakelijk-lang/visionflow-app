import { describe, expect, it } from 'vitest';
import { ResendEmailProvider, SuppressionGuard } from '../src/providers/email';
import { renderEmail } from '../src/lib/email-render';
import type { Sql } from '../src/db';

type Row = unknown[];
function fakeSql(suppressed: { reason: string } | null = null) {
  const rows: Row[] = [];
  const sql = {
    exec: async (_t: string, p: unknown[]) => { rows.push(p); return 1; },
    maybe: async (t: string) => (t.includes('email_suppressions') ? suppressed : null),
  } as unknown as Sql;
  return { sql, rows };
}
const input = { to: 'a@b.example', template: 'verify_email', subject: 'Your code', body: 'Your code is 123456' };
const opts = (env: string, over = {}) => ({ apiKey: 'test-key-not-real', from: 'x <no-reply@x.example>', env, sleep: async () => undefined, ...over });
const reply = (status: number, json: unknown = { id: 'em_1' }) => ({ ok: status >= 200 && status < 300, status, json: async () => json }) as unknown as Response;

describe('ResendEmailProvider', () => {
  it('sends the key only as a bearer header, sends HTML and text, and redacts the stored body in production', async () => {
    const { sql, rows } = fakeSql();
    let seen: { url: string; headers: Record<string, string>; body: string } | null = null;
    const fake = (async (url: string, init: { headers: Record<string, string>; body: string }) => { seen = { url, headers: init.headers, body: init.body }; return reply(200, { id: 'em_abc' }); }) as unknown as typeof fetch;
    await new ResendEmailProvider(sql, opts('production', { replyTo: 'support@x.example' }), fake).send(input);
    expect(seen!.url).toBe('https://api.resend.com/emails');
    expect(seen!.headers.authorization).toBe('Bearer test-key-not-real');
    expect(seen!.body).not.toContain('test-key-not-real');
    const sent = JSON.parse(seen!.body);
    expect(sent.text).toBe('Your code is 123456');
    expect(sent.html).toContain('123456');
    expect(sent.reply_to).toBe('support@x.example');
    expect(sent.headers).toBeUndefined();
    expect(rows.at(-1)).toEqual(['a@b.example', 'verify_email', 'Your code', '[redacted]', 'sent', 'em_abc', null]);
  });

  it('adds the one-click unsubscribe headers to product news only', async () => {
    const { sql } = fakeSql();
    const bodies: Record<string, unknown>[] = [];
    const fake = (async (_u: string, init: { body: string }) => { bodies.push(JSON.parse(init.body)); return reply(200); }) as unknown as typeof fetch;
    const p = new ResendEmailProvider(sql, opts('test'), fake);
    await p.send({ ...input, template: 'marketing_digest', unsubscribeUrl: 'https://api.x.example/v1/unsubscribe?u=1&t=2' });
    expect(bodies[0]!.headers).toEqual({ 'List-Unsubscribe': '<https://api.x.example/v1/unsubscribe?u=1&t=2>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });
  });

  it('retries a server error with the same idempotency key, so the message cannot be delivered twice', async () => {
    const { sql, rows } = fakeSql();
    const keys: string[] = [];
    const answers = [reply(503), reply(429), reply(200, { id: 'em_ok' })];
    const fake = (async (_u: string, init: { headers: Record<string, string> }) => { keys.push(init.headers['idempotency-key']!); return answers.shift()!; }) as unknown as typeof fetch;
    await new ResendEmailProvider(sql, opts('test'), fake).send(input);
    expect(keys.length).toBe(3);
    expect(new Set(keys).size).toBe(1);
    expect(rows.at(-1)![4]).toBe('sent');
    expect(rows.at(-1)![5]).toBe('em_ok');
  });

  it('does not retry a rejected request, and gives up after three tries on a server error', async () => {
    const { sql, rows } = fakeSql();
    let calls = 0;
    const rejected = (async () => { calls++; return reply(422); }) as unknown as typeof fetch;
    await expect(new ResendEmailProvider(sql, opts('test'), rejected).send(input)).rejects.toMatchObject({ code: 'EMAIL_FAILED' });
    expect(calls).toBe(1);
    expect(rows.at(-1)![6]).toBe('http 422');
    calls = 0;
    const down = (async () => { calls++; throw new Error('network'); }) as unknown as typeof fetch;
    await expect(new ResendEmailProvider(sql, opts('test'), down).send(input)).rejects.toMatchObject({ code: 'EMAIL_FAILED' });
    expect(calls).toBe(3);
    expect(rows.at(-1)![4]).toBe('failed');
  });
});

describe('SuppressionGuard', () => {
  const sent: string[] = [];
  const inner = { send: async (m: { template: string }) => { sent.push(m.template); } };
  it('blocks everything to a bounced address, and only product news to a complained one', async () => {
    sent.length = 0;
    const bounced = fakeSql({ reason: 'bounced' });
    await new SuppressionGuard(inner, bounced.sql).send(input);
    await new SuppressionGuard(inner, bounced.sql).send({ ...input, template: 'marketing_digest' });
    expect(sent).toEqual([]);
    expect(bounced.rows.at(-1)![3]).toBe('suppressed: bounced');

    const complained = fakeSql({ reason: 'complained' });
    await new SuppressionGuard(inner, complained.sql).send(input);
    await new SuppressionGuard(inner, complained.sql).send({ ...input, template: 'marketing_digest' });
    expect(sent).toEqual(['verify_email']);
  });
  it('sends normally when the address is not listed', async () => {
    sent.length = 0;
    await new SuppressionGuard(inner, fakeSql().sql).send(input);
    expect(sent).toEqual(['verify_email']);
  });
});

describe('renderEmail', () => {
  it('escapes markup, links https addresses without the closing full stop, and enlarges a code', () => {
    const { html, text } = renderEmail({ brand: 'Brand <b>', subject: 'S', body: 'Hi <script>alert(1)</script>\n\nOpen https://x.example/a?b=1&c=2.\n\nCode 654321' });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('Brand &lt;b&gt;');
    expect(html).toContain('<a href="https://x.example/a?b=1&amp;c=2" style="color:#0f6b5c">https://x.example/a?b=1&amp;c=2</a>.');
    expect(html).toContain('letter-spacing:4px;font-weight:700;color:#1b1b1f">654321</span>');
    expect(text).toContain('Code 654321');
  });
});
