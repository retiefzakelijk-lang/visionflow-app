import { createHmac, timingSafeEqual } from 'node:crypto';
import { AppError } from '../lib/errors';
import type { IdentityCheckResult } from './identity-check';

/**
 * Didit hosted identity check. We create a session, send the user to the returned URL, and receive a
 * signed webhook when it ends. The webhook only tells us a session finished: we always fetch the
 * decision from Didit with our API key before trusting it.
 */
const BASE = 'https://verification.didit.me';

export interface DiditConfig {
  apiKey: string;
  workflowId: string;
  webhookSecret: string;
  /** Old secret, accepted only while a rotation is in progress. */
  previousWebhookSecret?: string;
}

export interface DiditSession {
  sessionId: string;
  url: string;
}

type Fetch = typeof fetch;

export class DiditClient {
  constructor(
    private readonly cfg: DiditConfig,
    private readonly fetchFn: Fetch = fetch,
  ) {}

  private async call(path: string, init: RequestInit): Promise<unknown> {
    let res: Response;
    try {
      res = await this.fetchFn(`${BASE}${path}`, {
        ...init,
        headers: { 'content-type': 'application/json', 'x-api-key': this.cfg.apiKey },
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new AppError(502, 'ID_CHECK_FAILED', 'We could not reach the ID check. Try again in a moment.');
    }
    if (!res.ok) throw new AppError(502, 'ID_CHECK_FAILED', 'We could not reach the ID check. Try again in a moment.');
    return res.json();
  }

  async createSession(input: { userId: string; callbackUrl: string; expected?: { firstName?: string; lastName?: string; dateOfBirth?: string } }): Promise<DiditSession> {
    const body = {
      workflow_id: this.cfg.workflowId,
      vendor_data: input.userId,
      callback: input.callbackUrl,
      language: 'en',
      ...(input.expected
        ? {
            expected_details: {
              first_name: input.expected.firstName,
              last_name: input.expected.lastName,
              date_of_birth: input.expected.dateOfBirth,
            },
          }
        : {}),
    };
    const r = (await this.call('/v3/session/', { method: 'POST', body: JSON.stringify(body) })) as { session_id?: string; url?: string };
    if (!r.session_id || !r.url) throw new AppError(502, 'ID_CHECK_FAILED', 'We could not start the ID check. Try again in a moment.');
    return { sessionId: r.session_id, url: r.url };
  }

  async fetchResult(sessionId: string): Promise<IdentityCheckResult> {
    const d = await this.call(`/v3/session/${encodeURIComponent(sessionId)}/decision/`, { method: 'GET' });
    return mapDiditDecision(d);
  }

  /**
   * Verifies the webhook: X-Timestamp must be within 5 minutes, and either X-Signature-V2 (HMAC-SHA256 over the
   * body with sorted keys and compact JSON, which survives re-encoding by a proxy) or X-Signature (HMAC over the
   * exact raw body) must match one of our secrets. The deprecated X-Signature-Simple is never accepted because it
   * does not cover the decision body.
   */
  verifyWebhook(rawBody: string, headers: { signature?: string; signatureV2?: string; timestamp?: string }, now = Date.now()): boolean {
    const ts = Number(headers.timestamp);
    if (!Number.isFinite(ts) || Math.abs(now / 1000 - ts) > 300) return false;
    if (!headers.signature && !headers.signatureV2) return false;
    let ok = false;
    for (const secret of [this.cfg.webhookSecret, this.cfg.previousWebhookSecret]) {
      if (!secret) continue;
      if (headers.signature && hmacMatches(secret, rawBody, headers.signature)) ok = true;
      if (headers.signatureV2) {
        let canonical: string | null = null;
        try {
          canonical = canonicalJson(JSON.parse(rawBody));
        } catch {
          canonical = null;
        }
        if (canonical !== null && hmacMatches(secret, canonical, headers.signatureV2)) ok = true;
      }
    }
    return ok;
  }
}

function hmacMatches(secret: string, data: string, given: string): boolean {
  const a = Buffer.from(createHmac('sha256', secret).update(data).digest('hex'));
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Object keys sorted recursively, arrays kept in order, compact output, Unicode kept as is (Didit's V2 format). */
export function canonicalJson(value: unknown): string {
  const sort = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sort);
    if (v && typeof v === 'object') {
      return Object.keys(v as object).sort().reduce<Record<string, unknown>>((acc, k) => {
        acc[k] = sort((v as Record<string, unknown>)[k]);
        return acc;
      }, {});
    }
    return v;
  };
  return JSON.stringify(sort(value));
}

interface Block {
  status?: string;
  score?: number;
  full_name?: string;
  date_of_birth?: string;
  expiration_date?: string;
  warnings?: Array<{ risk?: string; log_type?: string; short_description?: string }>;
}

/** Didit scores run from 0 to 100; ours run from 0 to 1. */
export function mapDiditDecision(raw: unknown): IdentityCheckResult {
  const d = (raw ?? {}) as { id_verifications?: Block[]; liveness_checks?: Block[]; face_matches?: Block[] };
  const id = d.id_verifications?.[0];
  const live = d.liveness_checks?.[0];
  const face = d.face_matches?.[0];
  const warnText = (id?.warnings ?? []).map((w) => `${w.short_description ?? ''} ${w.log_type ?? ''}`.toLowerCase()).join(' ');
  const readable = !!id && !/low[_ ]quality|unreadable|blur|glare|not[_ ]readable/.test(warnText);
  return {
    readable,
    fullName: id?.full_name ?? null,
    dateOfBirth: id?.date_of_birth ?? null,
    documentExpiresOn: id?.expiration_date ?? null,
    tampered: /fake|forg|tamper|screen|photocopy|manipulat/.test(warnText),
    livenessPassed: !!live && live.status === 'Approved',
    faceMatchScore: typeof face?.score === 'number' ? Math.max(0, Math.min(1, face.score / 100)) : null,
  };
}
