import { createHmac, timingSafeEqual } from 'node:crypto';

/** Short-lived HMAC-signed URLs for private object access (spec §17). */
export class UrlSigner {
  constructor(
    private readonly secret: string,
    private readonly baseUrl: string,
  ) {}

  private sig(op: string, id: string, exp: number) {
    return createHmac('sha256', this.secret).update(`${op}:${id}:${exp}`).digest('base64url');
  }

  sign(op: 'get' | 'put', id: string, ttlSeconds: number): { url: string; expiresAt: Date } {
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    return {
      url: `${this.baseUrl}/v1/storage/${op}/${id}?exp=${exp}&sig=${this.sig(op, id, exp)}`,
      expiresAt: new Date(exp * 1000),
    };
  }

  verify(op: 'get' | 'put', id: string, exp: string | undefined, sig: string | undefined): boolean {
    const e = Number(exp);
    if (!sig || !Number.isFinite(e) || e < Date.now() / 1000) return false;
    const expected = Buffer.from(this.sig(op, id, e));
    const given = Buffer.from(sig);
    return expected.length === given.length && timingSafeEqual(expected, given);
  }
}
