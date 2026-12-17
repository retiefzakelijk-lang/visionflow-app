-- Legal details collected at sign-up, staff review of them, and UAE PASS account linking.
-- Which of these are mandatory is a compliance setting, not a schema rule (see docs/UAE_LEGAL_REQUIREMENTS.md).

ALTER TABLE business_profiles
  ADD COLUMN legal_name text,
  ADD COLUMN licence_authority text,
  ADD COLUMN licence_expires_on date,
  ADD COLUMN signatory_name text,
  ADD COLUMN signatory_role text,
  ADD COLUMN trn text,
  ADD COLUMN legal_submitted_at timestamptz;

ALTER TABLE creator_profiles
  ADD COLUMN date_of_birth date,
  ADD COLUMN residency text CHECK (residency IN ('resident','visitor')),
  ADD COLUMN id_type text CHECK (id_type IN ('emirates_id','passport','uae_pass')),
  ADD COLUMN licence_number text,
  ADD COLUMN licence_authority text,
  ADD COLUMN licence_expires_on date,
  ADD COLUMN trn text,
  ADD COLUMN identity_status text NOT NULL DEFAULT 'not_submitted'
    CHECK (identity_status IN ('not_submitted','pending','verified','rejected')),
  ADD COLUMN identity_review_note text,
  ADD COLUMN identity_reviewed_by uuid REFERENCES users(id),
  ADD COLUMN identity_reviewed_at timestamptz,
  ADD COLUMN legal_submitted_at timestamptz;
CREATE INDEX creator_identity_queue ON creator_profiles(identity_status, legal_submitted_at);

ALTER TABLE verification_documents DROP CONSTRAINT verification_documents_kind_check;
ALTER TABLE verification_documents ADD CONSTRAINT verification_documents_kind_check
  CHECK (kind IN ('trade_licence','identity','signatory_id','vat_certificate','freelance_licence','metrics_evidence','other'));
CREATE INDEX verification_documents_user ON verification_documents(user_id, kind, created_at DESC);

-- UAE PASS. Only the stable account id and the assurance level are stored, never the Emirates ID number.
ALTER TABLE users
  ADD COLUMN uaepass_uuid text UNIQUE,
  ADD COLUMN uaepass_user_type text CHECK (uaepass_user_type IN ('SOP1','SOP2','SOP3')),
  ADD COLUMN uaepass_full_name text,
  ADD COLUMN uaepass_linked_at timestamptz;

-- One-time values for the UAE PASS redirect flow. Only hashes are stored.
CREATE TABLE oauth_states (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  state_hash text NOT NULL UNIQUE,
  -- Set when a signed-in user is linking their account; NULL for sign-in.
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  -- After the callback: the one-time ticket the app exchanges for a session.
  ticket_hash text UNIQUE,
  result_user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

UPDATE platform_settings
   SET value = value || '{"requireBusinessVerificationToPay":true,"requireCreatorIdentityForPayout":true,"minimumCreatorAge":18}'::jsonb
 WHERE key = 'compliance';

INSERT INTO notification_templates (type, title, body)
VALUES ('legal_reviewed', 'Verification update', 'We reviewed your legal details. Open the app to see the result.')
ON CONFLICT (type) DO NOTHING;
