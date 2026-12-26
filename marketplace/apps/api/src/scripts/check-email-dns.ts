import { resolveTxt } from 'node:dns/promises';
import { checkEmailDomain } from '../lib/email-dns';

// Usage: pnpm --filter @cm/api email:check-dns <domain> [dkim-selector ...]   (Resend uses the selector "resend")
const [domain, ...selectors] = process.argv.slice(2);
if (!domain) {
  console.error('Usage: email:check-dns <domain> [dkim-selector ...]');
  process.exit(2);
}
const resolver = async (name: string) => (await resolveTxt(name)).map((chunks) => chunks.join(''));
try {
  const findings = await checkEmailDomain(domain, selectors.length ? selectors : ['resend'], resolver);
  for (const f of findings) console.log(`${f.level.toUpperCase().padEnd(4)} ${f.check}: ${f.message}`);
  process.exit(findings.some((f) => f.level === 'fail') ? 1 : 0);
} catch (e) {
  console.error((e as Error).message);
  process.exit(2);
}
