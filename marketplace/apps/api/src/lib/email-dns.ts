/**
 * Checks the DNS records that decide whether Gmail, Yahoo and Outlook accept our mail: SPF, DKIM and DMARC.
 * Pure parsing plus an injected resolver, so tests need no network. It only reads public DNS records and
 * never sends mail. Run it before launch and after any DNS change: `pnpm --filter @cm/api email:check-dns <domain>`.
 */
export type Level = 'ok' | 'warn' | 'fail';
export interface Finding {
  check: 'spf' | 'dkim' | 'dmarc';
  level: Level;
  message: string;
}
/** Returns the TXT records of a name, each joined from its chunks. A missing name returns an empty list. */
export type TxtResolver = (name: string) => Promise<string[]>;

const DOMAIN_RE = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
export const isValidDomain = (d: string) => DOMAIN_RE.test(d.toLowerCase());

/** Counts the terms in an SPF record that cost a DNS lookup. The standard allows ten in total. */
export function spfLookupTerms(record: string): number {
  return record
    .split(/\s+/)
    .filter((t) => /^[+\-~?]?(include:|a(:|\/|$)|mx(:|\/|$)|ptr(:|$)|exists:)/i.test(t) || /^redirect=/i.test(t)).length;
}

export function checkSpf(records: string[]): Finding[] {
  const spf = records.filter((r) => /^v=spf1(\s|$)/i.test(r.trim()));
  if (spf.length === 0) return [{ check: 'spf', level: 'fail', message: 'No SPF record. Add a TXT record that starts with v=spf1 and lists your mail provider.' }];
  if (spf.length > 1) return [{ check: 'spf', level: 'fail', message: 'More than one SPF record. Receivers treat this as an error, so merge them into one.' }];
  const rec = spf[0]!.trim();
  const out: Finding[] = [];
  const all = /(?:^|\s)([+\-~?]?)all(?:\s|$)/i.exec(rec);
  if (!all) out.push({ check: 'spf', level: 'warn', message: 'SPF record has no "all" term, so it does not say what to do with other senders. End it with -all or ~all.' });
  else if (all[1] === '+' || all[1] === '') out.push({ check: 'spf', level: 'fail', message: 'SPF ends with +all, which lets anyone send as your domain. Use -all or ~all.' });
  else if (all[1] === '?') out.push({ check: 'spf', level: 'fail', message: 'SPF ends with ?all (neutral), which gives no protection. Use -all or ~all.' });
  else if (all[1] === '~') out.push({ check: 'spf', level: 'ok', message: 'SPF ends with ~all (soft fail). Move to -all once DMARC reports show only your providers send.' });
  else out.push({ check: 'spf', level: 'ok', message: 'SPF ends with -all.' });
  const n = spfLookupTerms(rec);
  if (n > 10) out.push({ check: 'spf', level: 'fail', message: `SPF needs ${n} DNS lookups; the limit is 10, and above it SPF fails. Remove providers you no longer use.` });
  else if (n > 8) out.push({ check: 'spf', level: 'warn', message: `SPF uses ${n} of 10 allowed DNS lookups. Little room is left to add a provider.` });
  return out;
}

export function checkDkim(selector: string, records: string[]): Finding[] {
  const rec = records.find((r) => /(^|;)\s*v=DKIM1/i.test(r) || /(^|;)\s*p=/i.test(r));
  if (!rec) return [{ check: 'dkim', level: 'fail', message: `No DKIM key at ${selector}._domainkey. Copy the record your email provider shows for this domain.` }];
  const p = /(?:^|;)\s*p=([^;]*)/i.exec(rec);
  if (!p || p[1]!.replace(/\s+/g, '') === '') return [{ check: 'dkim', level: 'fail', message: `The DKIM key at ${selector}._domainkey is empty, which means it was revoked.` }];
  if (/(?:^|;)\s*t=[^;]*y/i.test(rec)) return [{ check: 'dkim', level: 'warn', message: `DKIM at ${selector} is in test mode (t=y). Remove the flag when sending is confirmed.` }];
  return [{ check: 'dkim', level: 'ok', message: `DKIM key found at ${selector}._domainkey.` }];
}

export function checkDmarc(records: string[]): Finding[] {
  const d = records.filter((r) => /^v=DMARC1\s*(;|$)/i.test(r.trim()));
  if (d.length === 0) return [{ check: 'dmarc', level: 'fail', message: 'No DMARC record at _dmarc. Gmail and Yahoo require one. Start with v=DMARC1; p=none; rua=mailto:<your report address>.' }];
  if (d.length > 1) return [{ check: 'dmarc', level: 'fail', message: 'More than one DMARC record. Receivers ignore all of them, so keep one.' }];
  const tags = new Map<string, string>();
  for (const part of d[0]!.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) tags.set(part.slice(0, i).trim().toLowerCase(), part.slice(i + 1).trim());
  }
  const out: Finding[] = [];
  const p = (tags.get('p') ?? '').toLowerCase();
  if (p === 'reject' || p === 'quarantine') out.push({ check: 'dmarc', level: 'ok', message: `DMARC policy is ${p}.` });
  else if (p === 'none') out.push({ check: 'dmarc', level: 'warn', message: 'DMARC policy is none: it meets the minimum but does not stop spoofing. Move to quarantine, then reject, when reports look clean.' });
  else out.push({ check: 'dmarc', level: 'fail', message: 'DMARC record has no valid p= policy (none, quarantine or reject).' });
  if (!/mailto:/i.test(tags.get('rua') ?? '')) out.push({ check: 'dmarc', level: 'warn', message: 'No rua= report address, so you will not see who sends as your domain.' });
  const pct = tags.get('pct');
  if (pct !== undefined && Number(pct) < 100) out.push({ check: 'dmarc', level: 'warn', message: `DMARC applies to only ${pct}% of mail (pct). Raise it to 100 when ready.` });
  const adkim = (tags.get('adkim') ?? 'r').toLowerCase();
  if (adkim !== 'r' && adkim !== 's') out.push({ check: 'dmarc', level: 'warn', message: 'adkim should be r or s.' });
  return out;
}

const hasDmarc = (records: string[]) => records.some((r) => /^v=DMARC1\s*(;|$)/i.test(r.trim()));

/**
 * DMARC lookup with the parent-domain fallback of RFC 7489: if `_dmarc.mail.example.com` has no record, the
 * receiver uses the one at `_dmarc.example.com`. Without a public suffix list the walk stops at two labels, so
 * for a name such as `mail.example.co.ae` it also asks `_dmarc.co.ae`, which holds no record and does no harm.
 */
export async function findDmarcRecords(domain: string, resolve: TxtResolver): Promise<string[]> {
  const labels = domain.split('.');
  for (let i = 0; i <= labels.length - 2; i++) {
    const records = await resolve(`_dmarc.${labels.slice(i).join('.')}`);
    if (hasDmarc(records)) return records;
  }
  return [];
}

export async function checkEmailDomain(domain: string, dkimSelectors: string[], resolve: TxtResolver): Promise<Finding[]> {
  const d = domain.trim().toLowerCase();
  if (!isValidDomain(d)) throw new Error('Not a valid domain name');
  for (const s of dkimSelectors) if (!/^[a-z0-9]([a-z0-9-]{0,62})$/i.test(s)) throw new Error('Not a valid DKIM selector');
  const safe = async (name: string) => {
    try {
      return await resolve(name);
    } catch {
      return [];
    }
  };
  const findings = [...checkSpf(await safe(d)), ...checkDmarc(await findDmarcRecords(d, safe))];
  for (const s of dkimSelectors) {
    findings.push(...checkDkim(s, await safe(`${s}._domainkey.${d}`)));
  }
  return findings;
}
