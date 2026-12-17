/**
 * Creates one staff account with a random password and a new authenticator (TOTP) secret.
 * This is how the first admin of a real deployment is made: there are no default admin
 * credentials anywhere in the product.
 *
 * Usage: pnpm --filter @cm/api admin:create -- --email you@company.com --name "Your Name" [--role admin|support]
 *
 * The password and authenticator secret are printed once to this terminal and stored only as a
 * hash (password) and in the users table (authenticator secret). Save them in a password
 * manager straight away. Run it from a trusted machine, never in CI, so the output is not kept
 * in build logs.
 */
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { ADMIN_PERMISSIONS } from '@cm/shared';
import { loadConfig } from '../config';
import { hashPassword } from '../auth/password';
import { sealSecret } from '../auth/secretbox';
import { newTotpSecret, otpauthUrl } from '../auth/totp';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const config = loadConfig();
  const email = arg('email')?.trim().toLowerCase();
  const name = arg('name')?.trim();
  const role = arg('role') ?? 'admin';
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !name) {
    throw new Error('Usage: admin:create -- --email you@company.com --name "Your Name" [--role admin|support]');
  }
  if (role !== 'admin' && role !== 'support') throw new Error('--role must be admin or support');

  const password = randomBytes(18).toString('base64url');
  const secret = newTotpSecret();
  // Admins get every permission; support staff get none of the financial or settings ones
  // until an admin grants them.
  const permissions = role === 'admin' ? [...ADMIN_PERMISSIONS] : [];

  const client = new pg.Client({ connectionString: config.DATABASE_URL });
  await client.connect();
  try {
    const existing = await client.query('SELECT 1 FROM users WHERE lower(email) = $1', [email]);
    if (existing.rowCount) throw new Error('An account with that email already exists. Nothing was changed.');
    await client.query(
      `INSERT INTO users (email, password_hash, full_name, role, permissions, email_verified_at, mfa_secret, mfa_enabled_at, is_demo)
       VALUES ($1,$2,$3,$4,$5,now(),$6,now(),false)`,
      [email, await hashPassword(password), name, role, permissions, sealSecret(config, secret)],
    );
  } finally {
    await client.end();
  }

  console.log(`
Staff account created.

  Email:               ${email}
  Role:                ${role}
  Password:            ${password}
  Authenticator setup: ${otpauthUrl(secret, email)}
  Authenticator key:   ${secret}

Save the password in a password manager and add the key to an authenticator app now.
They are not shown again. Clear this terminal's scrollback when you are done.
`);
}

main().catch((err) => {
  console.error((err as Error).message);
  process.exit(1);
});
