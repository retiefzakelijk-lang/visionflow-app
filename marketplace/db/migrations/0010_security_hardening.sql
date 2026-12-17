-- Security hardening.

-- UAE PASS: bind each flow to the device that started it. `verifier_hash` is the hash of a
-- secret returned only to the caller of /auth/uaepass/start; the ticket alone is no longer
-- enough to finish. The identity is written to the account only when the flow is completed by
-- that same caller, so the pending result is kept here until then.
ALTER TABLE oauth_states
  ADD COLUMN verifier_hash text,
  ADD COLUMN result_uuid text,
  ADD COLUMN result_user_type text,
  ADD COLUMN result_full_name text;

-- Flows started before this migration have no verifier and can no longer be completed.
DELETE FROM oauth_states;

-- Authenticator codes are single use: the last accepted time step is remembered.
ALTER TABLE users ADD COLUMN mfa_last_step bigint;
