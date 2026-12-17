-- Access tokens carry the account's token_version. Raising it (sign-out, password reset)
-- makes every access token issued before that moment stop working at once,
-- instead of staying valid until it expires.
ALTER TABLE users ADD COLUMN token_version integer NOT NULL DEFAULT 0;
