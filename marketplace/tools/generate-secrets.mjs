#!/usr/bin/env node
// Creates the server's own secrets (the ones no outside company issues) as random values.
// Run on the machine that will keep them: pnpm secrets:generate [file]
// The file is created with owner-only permissions, never overwritten, and ignored by git. The values
// are never printed. Move them into a password manager and the host's secret store, then delete the file.
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';

const file = process.argv[2] ?? '.env.generated';
if (existsSync(file)) {
  console.error(`${file} already exists. Move or delete it first, this tool never overwrites secrets.`);
  process.exit(1);
}
const names = ['JWT_SECRET', 'DATA_ENCRYPTION_KEY', 'STORAGE_SIGNING_SECRET', 'ANALYTICS_HASH_SECRET'];
const body = names.map((n) => `${n}=${randomBytes(32).toString('hex')}`).join('\n') + '\n';
writeFileSync(file, body, { mode: 0o600, flag: 'wx' });
console.log(`Wrote ${names.length} new secrets to ${file} (owner-only). Values are not shown.`);
console.log(`Names: ${names.join(', ')}`);
console.log('DATA_ENCRYPTION_KEY must be backed up: without it staff authenticator keys cannot be read.');
