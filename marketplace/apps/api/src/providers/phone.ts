import type { Sql } from '../db';

export type PhoneChannel = 'sms' | 'whatsapp';

export interface PhoneProvider {
  /** Which channels this provider can deliver on. */
  readonly channels: readonly PhoneChannel[];
  send(input: { to: string; channel: PhoneChannel; template: string; body: string }): Promise<void>;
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
  async send(input: { to: string; channel: PhoneChannel; template: string; body: string }) {
    await this.sql.exec(
      `INSERT INTO outbound_messages (channel, recipient, template, subject, body, status) VALUES ($1,$2,$3,NULL,$4,'sent')`,
      [input.channel, input.to, input.template, this.env === 'production' ? '[redacted]' : input.body],
    );
    if (this.env !== 'production' && this.env !== 'test') this.log(`[${input.channel}:${input.template}] to=${input.to} :: ${input.body}`);
  }
}
