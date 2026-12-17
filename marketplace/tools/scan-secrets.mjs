#!/usr/bin/env node
// Fails when a tracked file looks like it contains a real secret.
// Run: pnpm security:scan   (also runs in CI on every push and pull request).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const PATTERNS = [
  ['private key block', /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY(?: BLOCK)?-----/],
  ['AWS access key id', /\bAKIA[0-9A-Z]{16}\b/],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{30,}\b/],
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/],
  ['Stripe live or restricted key', /\b[sr]k_live_[A-Za-z0-9]{16,}\b/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['Anthropic API key', /\bsk-ant-[A-Za-z0-9_-]{20,}\b/],
  ['Twilio account or key sid', /\b(?:AC|SK)[0-9a-f]{32}\b/],
  ['JSON web token', /\beyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}\b/],
  ['secret assigned in code', /\b(?:secret|password|api[_-]?key|token)\b\s*[:=]\s*['"][A-Za-z0-9+/=_-]{24,}['"]/i],
];
// Test and demo files may hold obviously fake values.
const SKIP = [/^marketplace\/apps\/api\/test\//, /\.test\.ts$/, /pnpm-lock\.yaml$/, /package-lock\.json$/, /^marketplace\/tools\/scan-secrets\.mjs$/, /^marketplace\/docs\//, /\.env\.example$/];

const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', maxBuffer: 1 << 28 }).split('\0').filter(Boolean);
let found = 0;
for (const f of files) {
  if (SKIP.some((r) => r.test(f))) continue;
  let text;
  try {
    text = readFileSync(f, 'utf8');
  } catch {
    continue;
  }
  if (text.includes('\0') || text.length > 2_000_000) continue;
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    for (const [name, re] of PATTERNS) {
      if (re.test(line) && !/scan-secrets: allow/.test(line)) {
        console.error(`${f}:${i + 1}: possible ${name}`);
        found++;
      }
    }
  });
}
if (found) {
  console.error(`\n${found} possible secret(s). Remove them, rotate the secret, and read docs/SECRETS_ROTATION.md.`);
  process.exit(1);
}
console.log(`No secrets found in ${files.length} tracked files.`);
