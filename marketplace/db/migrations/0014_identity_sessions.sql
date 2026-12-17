-- Hosted ID check sessions (Didit). One row per session we start; the webhook looks the user up here.
-- Raw ID images stay with the provider. We keep only the outcome.
CREATE TABLE identity_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider text NOT NULL,
  provider_session_id text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'started' CHECK (status IN ('started','completed')),
  outcome text CHECK (outcome IN ('verified','rejected','staff')),
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE INDEX identity_sessions_user ON identity_sessions(user_id, created_at DESC);
