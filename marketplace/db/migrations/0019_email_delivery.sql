-- Email delivery: what the provider reported, and addresses that must not be mailed again.
ALTER TABLE outbound_messages ADD COLUMN delivery_status text, ADD COLUMN delivery_updated_at timestamptz;
CREATE INDEX outbound_messages_reference ON outbound_messages(provider_reference) WHERE provider_reference IS NOT NULL;

-- bounced: the address does not accept mail, so nothing is sent to it.
-- complained: the person marked a message as spam, so no marketing mail is sent to it.
-- unsubscribed: the person opted out of marketing mail.
CREATE TABLE email_suppressions (
  email text PRIMARY KEY,
  reason text NOT NULL CHECK (reason IN ('bounced','complained','unsubscribed')),
  detail text,
  created_at timestamptz NOT NULL DEFAULT now()
);
