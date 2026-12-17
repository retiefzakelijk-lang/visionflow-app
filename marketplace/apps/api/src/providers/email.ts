import type { Sql } from '../db';
import { AppError } from '../lib/errors';

export interface EmailProvider {
  send(input: { to: string; template: string; subject: string; body: string }): Promise<void>;
}

/**
 * Development email adapter: records the message in outbound_messages and logs it.
 * In production, implement an adapter for an approved transactional email provider.
 * Verification codes are only ever logged in non-production environments.
 */
export class LogEmailProvider implements EmailProvider {
  constructor(
    private readonly sql: Sql,
    private readonly log: (msg: string) => void,
    private readonly env: string,
  ) {}
  async send(input: { to: string; template: string; subject: string; body: string }) {
    await this.sql.exec(
      `INSERT INTO outbound_messages (channel, recipient, template, subject, body, status) VALUES ('email',$1,$2,$3,$4,'sent')`,
      [input.to, input.template, input.subject, this.env === 'production' ? '[redacted]' : input.body],
    );
    if (this.env !== 'production' && this.env !== 'test') this.log(`[email:${input.template}] to=${input.to} :: ${input.body}`);
  }
}

/**
 * Sends through Resend's HTTPS API. The API key comes only from the server environment
 * (RESEND_API_KEY) and is never logged or stored. Every attempt is recorded in outbound_messages;
 * in production the body (which can hold a one-time code) is stored redacted.
 */
export class ResendEmailProvider implements EmailProvider {
  constructor(
    private readonly sql: Sql,
    private readonly opts: { apiKey: string; from: string; env: string },
    private readonly fetchFn: typeof fetch = fetch,
  ) {}
  async send(input: { to: string; template: string; subject: string; body: string }) {
    let ok = false;
    try {
      const res = await this.fetchFn('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: `Bearer ${this.opts.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from: this.opts.from, to: [input.to], subject: input.subject, text: input.body }),
        signal: AbortSignal.timeout(10_000),
      });
      ok = res.ok;
    } catch {
      ok = false;
    }
    await this.sql.exec(
      `INSERT INTO outbound_messages (channel, recipient, template, subject, body, status) VALUES ('email',$1,$2,$3,$4,$5)`,
      [input.to, input.template, input.subject, this.opts.env === 'production' ? '[redacted]' : input.body, ok ? 'sent' : 'failed'],
    );
    if (!ok) throw new AppError(502, 'EMAIL_FAILED', 'We could not send the email. Try again in a moment.');
  }
}
