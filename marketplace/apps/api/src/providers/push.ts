export interface PushProvider {
  send(tokens: string[], message: { title: string; body: string; data?: Record<string, unknown> }): Promise<'sent' | 'failed'>;
}

export class LogPushProvider implements PushProvider {
  constructor(private readonly log: (msg: string) => void) {}
  async send(tokens: string[], message: { title: string; body: string }) {
    this.log(`[push] ${tokens.length} device(s): ${message.title} — ${message.body}`);
    return 'sent' as const;
  }
}

/** Expo push service adapter (https://docs.expo.dev/push-notifications/sending-notifications/). */
export class ExpoPushProvider implements PushProvider {
  async send(tokens: string[], message: { title: string; body: string; data?: Record<string, unknown> }) {
    try {
      const res = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(tokens.map((to) => ({ to, title: message.title, body: message.body, data: message.data }))),
      });
      return res.ok ? 'sent' : 'failed';
    } catch {
      return 'failed';
    }
  }
}
