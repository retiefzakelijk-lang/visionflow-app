-- Staff sessions: remember when the session family last passed MFA, so a refresh can keep the
-- MFA claim for a bounded window (ADMIN_MFA_SESSION_HOURS) without ever creating one.
ALTER TABLE refresh_tokens ADD COLUMN mfa_verified_at timestamptz;
