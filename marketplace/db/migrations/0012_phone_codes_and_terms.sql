-- Phone verification over SMS or WhatsApp, and a record of which version of each legal document
-- a person accepted, when, and in what context (sign-up or payment).

ALTER TABLE outbound_messages DROP CONSTRAINT outbound_messages_channel_check;
ALTER TABLE outbound_messages ADD CONSTRAINT outbound_messages_channel_check
  CHECK (channel IN ('email','sms','whatsapp','push'));

-- Which number the verification applies to. Changing the number clears phone_verified_at.
ALTER TABLE users ADD COLUMN phone_verified_number text;

CREATE TABLE terms_acceptances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document text NOT NULL CHECK (document IN ('terms','privacy','creator_rules','business_rules','payment_terms')),
  version text NOT NULL,
  context text NOT NULL CHECK (context IN ('signup','payment','update')),
  deal_id uuid REFERENCES deals(id) ON DELETE SET NULL,
  ip text,
  accepted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX terms_acceptances_user ON terms_acceptances(user_id, document, accepted_at DESC);

UPDATE platform_settings
   SET value = value || '{"requirePhoneVerification":true,"requireLicenceBeforeOffers":true,"requireCreatorPhoto":true}'::jsonb
 WHERE key = 'compliance';

-- Company details shown in the legal documents, and the links to our own pages. Empty until the
-- owner fills them in (Admin, Settings).
UPDATE platform_settings
   SET value = value || '{"companyName":"","companyAddress":"","governingLaw":"","disputeCourts":"","reviewedByLawyer":false}'::jsonb
 WHERE key = 'legal';
UPDATE platform_settings
   SET value = value || '{"social":{"website":"","instagram":"","tiktok":"","whatsapp":"","x":""}}'::jsonb
 WHERE key = 'brand';
