import type { Config } from '../config';

export interface ErrorReport {
  source: 'api' | 'mobile' | 'admin';
  name?: string;
  message: string;
  stack?: string;
  where?: string;
  requestId?: string;
  appVersion?: string;
  platform?: string;
}

/** Removes things that must never leave the server in an error report: emails, tokens, long digit runs and URL queries. */
export function scrub(text: string, max: number): string {
  return text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
    .replace(/\b(?:Bearer\s+)?eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[token]')
    .replace(/\b[A-Fa-f0-9]{32,}\b/g, '[secret]')
    .replace(/\+?\d[\d\s-]{7,}\d/g, '[number]')
    .replace(/\?[^\s)'"]+/g, '?[query]')
    .slice(0, max);
}

/**
 * Reports an unexpected error. Always logged. When ERROR_WEBHOOK_URL is set the scrubbed report is also posted there
 * (for example to a monitoring service or a chat webhook). Never throws and never waits on the network.
 */
export function reportError(cfg: Pick<Config, 'ERROR_WEBHOOK_URL' | 'NODE_ENV'>, log: { error: (o: unknown) => void }, r: ErrorReport): void {
  const clean = {
    source: r.source,
    name: scrub(r.name ?? 'Error', 80),
    message: scrub(r.message, 500),
    stack: r.stack ? scrub(r.stack, 4000) : undefined,
    where: r.where ? scrub(r.where, 200) : undefined,
    requestId: r.requestId?.slice(0, 64),
    appVersion: r.appVersion?.slice(0, 30),
    platform: r.platform?.slice(0, 20),
    env: cfg.NODE_ENV,
    at: new Date().toISOString(),
  };
  log.error({ errorReport: clean });
  if (!cfg.ERROR_WEBHOOK_URL) return;
  void fetch(cfg.ERROR_WEBHOOK_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: `[${clean.source}] ${clean.name}: ${clean.message}`, report: clean }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => undefined);
}
