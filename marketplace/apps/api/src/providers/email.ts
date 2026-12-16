import type { Sql } from '../db';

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
