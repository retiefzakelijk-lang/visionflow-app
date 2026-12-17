import type { Sql } from '../db';
import { AppError } from '../lib/errors';

export type PhoneChannel = 'sms' | 'whatsapp';

export interface PhoneProvider {
  /** Which channels this provider can deliver on. */
  readonly channels: readonly PhoneChannel[];
  /** `code` is the one-time code inside `body`, for providers that send it through an approved template. */
  send(input: { to: string; channel: PhoneChannel; template: string; body: string; code?: string }): Promise<void>;
}

/**
 * Development adapter for SMS and WhatsApp: records the message in outbound_messages and logs it.
 * Nothing leaves the server, so no real phone ever receives a code from this adapter. Before launch
 * it must be replaced by an adapter for an approved SMS and WhatsApp provider (see
 * docs/SECRETS_AND_ACCESS.md). In production it redacts the code from what it records.
 */
export class LogPhoneProvider implements PhoneProvider {
  readonly channels: readonly PhoneChannel[] = ['sms', 'whatsapp'];
  constructor(
    private readonly sql: Sql,
    private readonly log: (msg: string) => void,
    private readonly env: string,
  ) {}
  async send(input: { to: string; channel: PhoneChannel; template: string; body: string; code?: string }) {
    await this.sql.exec(
      `INSERT INTO outbound_messages (channel, recipient, template, subject, body, status) VALUES ($1,$2,$3,NULL,$4,'sent')`,
      [input.channel, input.to, input.template, this.env === 'production' ? '[redacted]' : input.body],
    );
    if (this.env !== 'production' && this.env !== 'test') this.log(`[${input.channel}:${input.template}] to=${input.to} :: ${input.body}`);
  }
}

export interface TwilioOptions {
  accountSid: string;
  authToken: string;
  /** Sender for text messages: a number in E.164 form, or a Messaging Service id starting with MG. Leave out to disable SMS. */
  smsFrom?: string;
  /** WhatsApp sender in E.164 form. Leave out to disable WhatsApp. */
  whatsappFrom?: string;
  /** Approved WhatsApp authentication template (Content SID, starts with HX). Business-started WhatsApp messages need one. */
  whatsappContentSid?: string;
  env: string;
}

/**
 * Sends through Twilio's HTTPS API. Credentials come only from the server environment. Each attempt
 * is recorded in outbound_messages (body redacted in production). Channels without a sender are not
 * offered, so the app never promises a code it cannot send.
 */
export class TwilioPhoneProvider implements PhoneProvider {
  readonly channels: readonly PhoneChannel[];
  constructor(
    private readonly sql: Sql,
    private readonly o: TwilioOptions,
    private readonly fetchFn: typeof fetch = fetch,
  ) {
    this.channels = [...(o.smsFrom ? (['sms'] as const) : []), ...(o.whatsappFrom && o.whatsappContentSid ? (['whatsapp'] as const) : [])];
  }
  async send(input: { to: string; channel: PhoneChannel; template: string; body: string; code?: string }) {
    const form = new URLSearchParams();
    if (input.channel === 'sms') {
      form.set('To', input.to);
      form.set(this.o.smsFrom!.startsWith('MG') ? 'MessagingServiceSid' : 'From', this.o.smsFrom!);
      form.set('Body', input.body);
    } else {
      form.set('To', `whatsapp:${input.to}`);
      form.set('From', `whatsapp:${this.o.whatsappFrom!}`);
      form.set('ContentSid', this.o.whatsappContentSid!);
      form.set('ContentVariables', JSON.stringify({ '1': input.code ?? '' }));
    }
    let ok = false;
    try {
      const res = await this.fetchFn(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(this.o.accountSid)}/Messages.json`, {
        method: 'POST',
        headers: { authorization: `Basic ${Buffer.from(`${this.o.accountSid}:${this.o.authToken}`).toString('base64')}`, 'content-type': 'application/x-www-form-urlencoded' },
        body: form,
        signal: AbortSignal.timeout(10_000),
      });
      ok = res.ok;
    } catch {
      ok = false;
    }
    await this.sql.exec(
      `INSERT INTO outbound_messages (channel, recipient, template, subject, body, status) VALUES ($1,$2,$3,NULL,$4,$5)`,
      [input.channel, input.to, input.template, this.o.env === 'production' ? '[redacted]' : input.body, ok ? 'sent' : 'failed'],
    );
    if (!ok) throw new AppError(502, 'PHONE_FAILED', 'We could not send the code. Try again in a moment.');
  }
}
