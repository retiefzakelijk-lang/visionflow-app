-- State for MockPaymentProvider ONLY. This table stands in for the provider's own systems
-- in development/test. It is never read by business logic, which only trusts verified
-- webhooks or the provider's status API. Safe to leave empty in production.
CREATE TABLE sandbox_provider_objects (
  reference text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('payment','refund','payout','account')),
  amount bigint,
  currency char(3),
  status text NOT NULL,
  idempotency_key text UNIQUE,
  parent_reference text,
  metadata jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
