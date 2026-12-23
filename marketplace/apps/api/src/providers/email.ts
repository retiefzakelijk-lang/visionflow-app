import { randomUUID } from 'node:crypto';
import type { Sql } from '../db';
import { AppError } from '../lib/errors';
import { renderEmail } from '../lib/email-render';

export interface EmailMessage {
  to: string;
  template: string;
  subject: string;
  body: string;
  /** Set for product news. Adds the one-click unsubscribe headers that Gmail and Yahoo require. */
  unsubscribeUrl?: string;
}

export interface EmailProvider {
  send(input: EmailMessage): Promise<void>;
}

const isMarketing = (m: EmailMessage) => m.template.startsWith('marketing') || !!m.unsubscribeUrl;

async function brandName(sql: Sql): Promise<string | undefined> {
  try {
    const row = await sql.maybe<{ name: string | null }>(`SELECT value->>'name' AS name FROM platform_settings WHERE key='brand'`);
    return row?.name ?? undefined;
  } catch {
    return undefined;
  }
}

/**
 * Development email adapter: records the message in outbound_messages and logs it.
 * Verification codes are only ever logged in non-production environments.
 */
export class LogEmailProvider implements EmailProvider {
  constructor(
    private readonly sql: Sql,
    private readonly log: (msg: string) => void,
    private readonly env: string,
  ) {}
  async send(input: EmailMessage) {
    await this.sql.exec(
      `INSERT INTO outbound_messages (channel, recipient, template, subject, body, status) VALUES ('email',$1,$2,$3,$4,'sent')`,
      [input.to, input.template, input.subject, this.env === 'production' ? '[redacted]' : input.body],
    );
    if (this.env !== 'production' && this.env !== 'test') this.log(`[email:${input.template}] to=${input.to} :: ${input.body}`);
  }
}

export interface ResendOptions {
  apiKey: string;
  from: string;
  env: string;
  replyTo?: string;
  /** Test hook: waits between attempts. */
  sleep?: (ms: number) => Promise<void>;
}

const RETRY_DELAYS_MS = [400, 1500];

/**
 * Sends through Resend's HTTPS API. The API key comes only from the server environment and is
 * never logged or stored. Each message goes out as HTML with a plain text twin. A network error, a
 * rate limit or a server error is retried twice with the same idempotency key, so a retry can never
 * deliver the message twice. Every message is recorded in outbound_messages with the provider's
 * reference; in production the body (which can hold a one-time code) is stored redacted.
 */
export class ResendEmailProvider implements EmailProvider {
  constructor(
    private readonly sql: Sql,
    private readonly opts: ResendOptions,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async send(input: EmailMessage) {
    const { html, text } = renderEmail({ brand: await brandName(this.sql), subject: input.subject, body: input.body });
    const headers: Record<string, string> = {};
    if (input.unsubscribeUrl) {
      headers['List-Unsubscribe'] = `<${input.unsubscribeUrl}>`;
      headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
    }
    const payload = JSON.stringify({
      from: this.opts.from,
      to: [input.to],
      ...(this.opts.replyTo ? { reply_to: this.opts.replyTo } : {}),
      subject: input.subject,
      text,
      html,
      ...(Object.keys(headers).length ? { headers } : {}),
      tags: [{ name: 'template', value: input.template.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 256) }],
    });
    const idempotencyKey = `${input.template}/${randomUUID()}`;
    const sleep = this.opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
    let reference: string | null = null;
    let error: string | null = null;

    for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
      let retry = false;
      try {
        const res = await this.fetchFn('https://api.resend.com/emails', {
          method: 'POST',
          headers: { authorization: `Bearer ${this.opts.apiKey}`, 'content-type': 'application/json', 'idempotency-key': idempotencyKey },
          body: payload,
          signal: AbortSignal.timeout(10_000),
        });
        if (res.ok) {
          const json = (await res.json().catch(() => null)) as { id?: string } | null;
          reference = typeof json?.id === 'string' ? json.id : null;
          error = null;
          break;
        }
        // Only the status code is kept: the provider's text can name the address or the key.
        error = `http ${res.status}`;
        retry = res.status === 429 || res.status >= 500;
      } catch {
        error = 'network';
        retry = true;
      }
      if (!retry || attempt === RETRY_DELAYS_MS.length) break;
      await sleep(RETRY_DELAYS_MS[attempt]!);
    }

    await this.sql.exec(
      `INSERT INTO outbound_messages (channel, recipient, template, subject, body, status, provider_reference, error) VALUES ('email',$1,$2,$3,$4,$5,$6,$7)`,
      [input.to, input.template, input.subject, this.opts.env === 'production' ? '[redacted]' : input.body, error ? 'failed' : 'sent', reference, error],
    );
    if (error) throw new AppError(502, 'EMAIL_FAILED', 'We could not send the email. Try again in a moment.');
  }
}

/**
 * Wraps a provider so mail is not sent to an address that bounced, and product news is not sent to an
 * address that complained or unsubscribed. Account mail (codes, alerts) still reaches an address that
 * only complained or unsubscribed, because the person needs it. A skipped message is recorded.
 */
export class SuppressionGuard implements EmailProvider {
  constructor(
    private readonly inner: EmailProvider,
    private readonly sql: Sql,
  ) {}
  async send(input: EmailMessage) {
    const row = await this.sql.maybe<{ reason: string }>(`SELECT reason FROM email_suppressions WHERE email=$1`, [input.to.toLowerCase()]);
    if (row && (row.reason === 'bounced' || isMarketing(input))) {
      await this.sql.exec(
        `INSERT INTO outbound_messages (channel, recipient, template, subject, body, status, error) VALUES ('email',$1,$2,$3,'[not sent]','skipped',$4)`,
        [input.to, input.template, input.subject, `suppressed: ${row.reason}`],
      );
      return;
    }
    await this.inner.send(input);
  }
}
