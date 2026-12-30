import type { Config } from '../config';

/**
 * UAE PASS (the UAE national digital identity) sign-in, OAuth 2.0 authorization-code flow.
 *
 * This adapter is OFF by default. UAE PASS has no self-service route to production: the company
 * must be onboarded as a service provider, pass a staging assessment and be issued credentials.
 * Until then `available` is false and the apps do not show the button.
 *
 * Endpoints and scope follow the public UAE PASS developer documentation. They were not
 * exercised against the live service from this codebase; run the staging assessment before
 * switching UAEPASS_MODE to production. See docs/UAE_LEGAL_REQUIREMENTS.md.
 */
export interface UaePassProfile {
  /** Stable account id. The only safe key for linking accounts. */
  uuid: string;
  /** SOP1 = unverified (email and mobile only). SOP2 / SOP3 = Emirates ID verified. */
  userType: 'SOP1' | 'SOP2' | 'SOP3';
  fullName: string | null;
  email: string | null;
}

export interface UaePassProvider {
  readonly available: boolean;
  readonly environment: 'staging' | 'production' | null;
  authorizeUrl(state: string, channel: 'web' | 'app'): string;
  /** Exchanges the code and reads the profile. Throws on any failure; nothing is trusted from the redirect itself. */
  exchange(code: string): Promise<UaePassProfile>;
}

export class UaePassNotConfigured implements UaePassProvider {
  readonly available = false;
  readonly environment = null;
  authorizeUrl(): string {
    throw new Error('UAE PASS is not configured');
  }
  async exchange(): Promise<UaePassProfile> {
    throw new Error('UAE PASS is not configured');
  }
}

const HOSTS = { staging: 'https://stg-id.uaepass.ae', production: 'https://id.uaepass.ae' } as const;
const SCOPE = 'urn:uae:digitalid:profile:general';
/** Every call to UAE PASS is bounded so a slow or silent provider cannot hold a request open (same limit as the other providers). */
const TIMEOUT_MS = 10_000;
const ACR = {
  web: 'urn:safelayer:tws:policies:authentication:level:low',
  app: 'urn:digitalid:authentication:flow:mobileondevice',
} as const;

type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export class UaePassOAuth implements UaePassProvider {
  readonly available = true;
  constructor(
    readonly environment: 'staging' | 'production',
    private readonly clientId: string,
    private readonly clientSecret: string,
    private readonly redirectUri: string,
    private readonly fetchImpl: Fetch = fetch as unknown as Fetch,
  ) {}

  authorizeUrl(state: string, channel: 'web' | 'app'): string {
    const q = new URLSearchParams({
      response_type: 'code',
      client_id: this.clientId,
      scope: SCOPE,
      state,
      redirect_uri: this.redirectUri,
      acr_values: ACR[channel],
    });
    return `${HOSTS[this.environment]}/idshub/authorize?${q.toString()}`;
  }

  async exchange(code: string): Promise<UaePassProfile> {
    const host = HOSTS[this.environment];
    const basic = Buffer.from(`${this.clientId}:${this.clientSecret}`).toString('base64');
    const tokenRes = await this.fetchImpl(`${host}/idshub/token`, {
      method: 'POST',
      headers: { authorization: `Basic ${basic}`, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: this.redirectUri }).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!tokenRes.ok) throw new Error(`UAE PASS token request failed (${tokenRes.status})`);
    const token = (await tokenRes.json()) as { access_token?: unknown };
    if (typeof token.access_token !== 'string' || !token.access_token) throw new Error('UAE PASS returned no access token');

    const infoRes = await this.fetchImpl(`${host}/idshub/userinfo`, { headers: { authorization: `Bearer ${token.access_token}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!infoRes.ok) throw new Error(`UAE PASS profile request failed (${infoRes.status})`);
    const info = (await infoRes.json()) as Record<string, unknown>;
    const uuid = typeof info.uuid === 'string' ? info.uuid : '';
    const userType = info.userType;
    if (!uuid) throw new Error('UAE PASS profile has no uuid');
    if (userType !== 'SOP1' && userType !== 'SOP2' && userType !== 'SOP3') throw new Error('UAE PASS profile has an unknown account level');
    const name = typeof info.fullnameEN === 'string' && info.fullnameEN.trim()
      ? info.fullnameEN.trim()
      : [info.firstnameEN, info.lastnameEN].filter((v): v is string => typeof v === 'string' && !!v).join(' ') || null;
    // The Emirates ID number (`idn`) is deliberately not read or stored.
    return { uuid, userType, fullName: name, email: typeof info.email === 'string' ? info.email : null };
  }
}

export function uaePassFromConfig(cfg: Config): UaePassProvider {
  if (cfg.UAEPASS_MODE === 'off' || !cfg.UAEPASS_CLIENT_ID || !cfg.UAEPASS_CLIENT_SECRET) return new UaePassNotConfigured();
  return new UaePassOAuth(
    cfg.UAEPASS_MODE,
    cfg.UAEPASS_CLIENT_ID,
    cfg.UAEPASS_CLIENT_SECRET,
    cfg.UAEPASS_REDIRECT_URI ?? `${cfg.PUBLIC_API_URL}/v1/auth/uaepass/callback`,
  );
}
