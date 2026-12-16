-- Creator Marketplace — initial schema
-- Plain PostgreSQL (>= 14). Compatible with Supabase Postgres.
-- Conventions: UUID PKs, timestamptz, money as BIGINT minor units + currency,
-- financial tables are append-only (no DELETE; enforced by trigger).

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION forbid_delete() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'Rows in % are immutable financial/audit records and cannot be deleted', TG_TABLE_NAME; END;
$$ LANGUAGE plpgsql;

-- ============ Identity ============
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email citext NOT NULL UNIQUE,
  password_hash text,
  auth_provider text NOT NULL DEFAULT 'password',
  auth_provider_id text,
  full_name text NOT NULL,
  phone text,
  role text NOT NULL CHECK (role IN ('business','creator','admin','support')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','restricted','suspended','deleted')),
  permissions text[] NOT NULL DEFAULT '{}',
  email_verified_at timestamptz,
  phone_verified_at timestamptz,
  mfa_secret text,
  mfa_enabled_at timestamptz,
  marketing_consent boolean NOT NULL DEFAULT false,
  terms_accepted_at timestamptz,
  failed_login_count int NOT NULL DEFAULT 0,
  locked_until timestamptz,
  deletion_requested_at timestamptz,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (auth_provider, auth_provider_id)
);
CREATE TRIGGER users_updated BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE refresh_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  family_id uuid NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  replaced_by uuid,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX refresh_tokens_user ON refresh_tokens(user_id);

CREATE TABLE verification_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('verify_email','verify_phone','reset_password')),
  code_hash text NOT NULL,
  attempts int NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX verification_codes_lookup ON verification_codes(user_id, purpose, created_at DESC);

-- Outbound email log (dev adapter writes here so codes are inspectable locally; prod adapter records delivery state only).
CREATE TABLE outbound_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel text NOT NULL CHECK (channel IN ('email','sms','push')),
  recipient text NOT NULL,
  template text NOT NULL,
  subject text,
  body text,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','failed','skipped')),
  provider_reference text,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============ Reference data ============
CREATE TABLE categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  position int NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true
);

CREATE TABLE cities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  emirate text NOT NULL,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  UNIQUE (emirate, name)
);

-- ============ Uploads / storage ============
CREATE TABLE uploads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES users(id),
  purpose text NOT NULL,
  deal_id uuid,
  storage_key text NOT NULL UNIQUE,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  declared_size_bytes bigint NOT NULL,
  size_bytes bigint,
  sha256 text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','uploaded','rejected')),
  scan_status text NOT NULL DEFAULT 'not_scanned' CHECK (scan_status IN ('not_scanned','clean','infected','unavailable')),
  rejection_reason text,
  is_public boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE INDEX uploads_owner ON uploads(owner_user_id);

-- ============ Profiles ============
CREATE TABLE business_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL UNIQUE REFERENCES users(id),
  business_name text NOT NULL,
  business_type text NOT NULL,
  category_id uuid REFERENCES categories(id),
  description text,
  website_url text,
  instagram_handle text,
  tiktok_handle text,
  country_code char(2) NOT NULL DEFAULT 'AE',
  emirate text NOT NULL,
  city text NOT NULL,
  area text,
  business_email text,
  business_phone text,
  logo_upload_id uuid REFERENCES uploads(id),
  trade_licence_number text,
  status text NOT NULL DEFAULT 'incomplete' CHECK (status IN ('incomplete','pending_review','active','restricted','suspended')),
  verification_status text NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified','pending','verified','rejected')),
  review_note text,
  marketing_goal text,
  preferred_categories text[] NOT NULL DEFAULT '{}',
  budget_min bigint,
  budget_max bigint,
  preferred_platforms text[] NOT NULL DEFAULT '{}',
  preferred_emirates text[] NOT NULL DEFAULT '{}',
  onboarding_completed_at timestamptz,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER business_profiles_updated BEFORE UPDATE ON business_profiles FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Prepared for team roles (MVP: exactly one owner per business).
CREATE TABLE business_members (
  business_id uuid NOT NULL REFERENCES business_profiles(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner','admin','campaign_manager','finance_viewer')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, user_id)
);

CREATE TABLE creator_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES users(id),
  display_name text NOT NULL,
  legal_name text,
  bio text,
  avatar_upload_id uuid REFERENCES uploads(id),
  country_code char(2) NOT NULL DEFAULT 'AE',
  emirate text NOT NULL,
  city text NOT NULL,
  languages text[] NOT NULL DEFAULT '{English}',
  available_for_work boolean NOT NULL DEFAULT true,
  profile_status text NOT NULL DEFAULT 'draft' CHECK (profile_status IN ('draft','pending_review','active','needs_changes','restricted','suspended')),
  permit_status text NOT NULL DEFAULT 'not_submitted' CHECK (permit_status IN ('not_submitted','pending','verified','rejected','expired','needs_information')),
  profile_verified_at timestamptz,
  review_note text,
  submitted_at timestamptz,
  -- Denormalised search fields, recomputed server-side whenever social accounts/packages change.
  search_followers bigint,
  search_avg_views bigint,
  search_engagement_bps int,
  search_uae_audience_bps int,
  search_starting_price bigint,
  search_metrics_source text,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER creator_profiles_updated BEFORE UPDATE ON creator_profiles FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE INDEX creator_profiles_discovery ON creator_profiles(profile_status, emirate, search_starting_price);
CREATE INDEX creator_profiles_followers ON creator_profiles(search_followers DESC) WHERE profile_status = 'active';
CREATE INDEX creator_profiles_name_trgm ON creator_profiles(lower(display_name));

CREATE TABLE creator_category_links (
  creator_id uuid NOT NULL REFERENCES creator_profiles(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES categories(id),
  is_primary boolean NOT NULL DEFAULT false,
  PRIMARY KEY (creator_id, category_id)
);
CREATE INDEX creator_category_by_category ON creator_category_links(category_id);

CREATE TABLE social_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id uuid NOT NULL REFERENCES creator_profiles(id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('instagram','tiktok','youtube')),
  handle text NOT NULL,
  profile_url text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (creator_id, platform)
);
CREATE TRIGGER social_accounts_updated BEFORE UPDATE ON social_accounts FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Every metrics change is a new snapshot; the latest one is displayed with its provenance.
CREATE TABLE social_metrics_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  social_account_id uuid NOT NULL REFERENCES social_accounts(id) ON DELETE CASCADE,
  followers bigint NOT NULL,
  avg_views bigint,
  avg_likes bigint,
  avg_comments bigint,
  engagement_bps int,
  uae_audience_bps int,
  audience_countries jsonb NOT NULL DEFAULT '{}',
  source text NOT NULL CHECK (source IN ('platform_api','creator_submitted','admin_verified')),
  evidence_upload_id uuid REFERENCES uploads(id),
  verified_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX social_metrics_latest ON social_metrics_snapshots(social_account_id, created_at DESC);

CREATE TABLE creator_portfolio_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id uuid NOT NULL REFERENCES creator_profiles(id) ON DELETE CASCADE,
  upload_id uuid NOT NULL REFERENCES uploads(id),
  platform text,
  format text NOT NULL CHECK (format IN ('image','video')),
  caption text,
  public_post_url text,
  rights_confirmed_at timestamptz NOT NULL,
  position int NOT NULL DEFAULT 0,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX portfolio_by_creator ON creator_portfolio_items(creator_id, position) WHERE deleted_at IS NULL;

CREATE TABLE creator_packages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id uuid NOT NULL REFERENCES creator_profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  platform text NOT NULL,
  deliverable_type text NOT NULL,
  quantity int NOT NULL CHECK (quantity > 0),
  max_duration_seconds int,
  delivery_mode text NOT NULL CHECK (delivery_mode IN ('posted','ugc_only')),
  price bigint NOT NULL CHECK (price > 0),
  currency char(3) NOT NULL DEFAULT 'AED',
  delivery_days int NOT NULL,
  revisions_included int NOT NULL DEFAULT 1,
  usage_rights text NOT NULL,
  usage_rights_days int,
  description text,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER creator_packages_updated BEFORE UPDATE ON creator_packages FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE INDEX packages_by_creator ON creator_packages(creator_id) WHERE archived_at IS NULL;
CREATE INDEX packages_by_type ON creator_packages(deliverable_type) WHERE archived_at IS NULL;

CREATE TABLE package_addons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id uuid NOT NULL REFERENCES creator_packages(id) ON DELETE CASCADE,
  title text NOT NULL,
  price bigint NOT NULL CHECK (price > 0)
);

CREATE TABLE permit_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id uuid NOT NULL REFERENCES creator_profiles(id) ON DELETE CASCADE,
  has_permit boolean NOT NULL,
  permit_number text,
  issuing_authority text,
  expires_on date,
  document_upload_id uuid REFERENCES uploads(id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','rejected','expired','needs_information','superseded')),
  reviewed_by uuid REFERENCES users(id),
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX permits_queue ON permit_submissions(status, created_at);

CREATE TABLE verification_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  kind text NOT NULL CHECK (kind IN ('trade_licence','identity','metrics_evidence','other')),
  upload_id uuid NOT NULL REFERENCES uploads(id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected')),
  reviewed_by uuid REFERENCES users(id),
  review_note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE saved_creators (
  business_id uuid NOT NULL REFERENCES business_profiles(id) ON DELETE CASCADE,
  creator_id uuid NOT NULL REFERENCES creator_profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, creator_id)
);

-- ============ Campaigns ============
CREATE TABLE campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES business_profiles(id),
  title text NOT NULL,
  goal text NOT NULL,
  description text NOT NULL,
  category_id uuid REFERENCES categories(id),
  platforms text[] NOT NULL,
  compensation_type text NOT NULL CHECK (compensation_type IN ('paid','product_exchange','mixed')),
  budget_min bigint,
  budget_max bigint,
  emirate text,
  location_details text,
  usage_rights text NOT NULL,
  application_deadline date NOT NULL,
  content_deadline_days int NOT NULL,
  min_followers bigint,
  requires_permit boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','closed')),
  published_at timestamptz,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER campaigns_updated BEFORE UPDATE ON campaigns FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE INDEX campaigns_open ON campaigns(status, application_deadline);

CREATE TABLE campaign_deliverables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  deliverable_type text NOT NULL,
  quantity int NOT NULL,
  delivery_mode text NOT NULL CHECK (delivery_mode IN ('posted','ugc_only'))
);

CREATE TABLE campaign_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES campaigns(id),
  creator_id uuid NOT NULL REFERENCES creator_profiles(id),
  pitch text NOT NULL,
  package_id uuid REFERENCES creator_packages(id),
  proposed_price bigint NOT NULL CHECK (proposed_price > 0),
  availability text,
  portfolio_item_ids uuid[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','shortlisted','accepted','rejected','withdrawn')),
  deal_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (campaign_id, creator_id)
);
CREATE TRIGGER campaign_applications_updated BEFORE UPDATE ON campaign_applications FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ============ Deals, offers, conversations ============
CREATE SEQUENCE deal_reference_seq START 1001;

CREATE TABLE deals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE DEFAULT ('CM-' || nextval('deal_reference_seq')),
  business_id uuid NOT NULL REFERENCES business_profiles(id),
  creator_id uuid NOT NULL REFERENCES creator_profiles(id),
  campaign_id uuid REFERENCES campaigns(id),
  application_id uuid REFERENCES campaign_applications(id),
  status text NOT NULL,
  previous_status text,
  delivery_mode text NOT NULL CHECK (delivery_mode IN ('posted','ugc_only')),
  -- Immutable snapshot of the accepted offer version (set exactly once on acceptance).
  draft_terms jsonb,
  agreed_offer_version_id uuid,
  agreed_terms jsonb,
  agreed_price bigint,
  agreed_at timestamptz,
  revisions_included int NOT NULL DEFAULT 0,
  revisions_used int NOT NULL DEFAULT 0,
  funded_at timestamptz,
  deadline_at timestamptz,
  review_due_at timestamptz,
  completed_at timestamptz,
  cancelled_reason text,
  is_demo boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT deals_status_check CHECK (status IN ('draft','offer_sent','counter_offered','accepted_pending_payment','payment_pending','payment_funded','in_progress','content_submitted','business_review','changes_requested','content_approved','awaiting_live_post','live_post_submitted','live_post_confirmed','payout_pending','payout_processing','completed','disputed','cancelled','expired','refunded','on_hold'))
);
CREATE TRIGGER deals_updated BEFORE UPDATE ON deals FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE INDEX deals_business ON deals(business_id, updated_at DESC);
CREATE INDEX deals_creator ON deals(creator_id, updated_at DESC);
CREATE INDEX deals_status ON deals(status);

-- Agreed terms can never change once set.
CREATE OR REPLACE FUNCTION protect_agreed_terms() RETURNS trigger AS $$
BEGIN
  IF OLD.agreed_offer_version_id IS NOT NULL AND (
     NEW.agreed_offer_version_id IS DISTINCT FROM OLD.agreed_offer_version_id OR
     NEW.agreed_terms IS DISTINCT FROM OLD.agreed_terms OR
     NEW.agreed_price IS DISTINCT FROM OLD.agreed_price) THEN
    RAISE EXCEPTION 'Agreed deal terms are immutable';
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER deals_protect_terms BEFORE UPDATE ON deals FOR EACH ROW EXECUTE FUNCTION protect_agreed_terms();

ALTER TABLE campaign_applications ADD CONSTRAINT campaign_applications_deal_fk FOREIGN KEY (deal_id) REFERENCES deals(id);
ALTER TABLE uploads ADD CONSTRAINT uploads_deal_fk FOREIGN KEY (deal_id) REFERENCES deals(id);

-- `offers` groups the negotiation thread for a deal; versions are immutable.
CREATE TABLE offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL UNIQUE REFERENCES deals(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE offer_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id uuid NOT NULL REFERENCES offers(id),
  deal_id uuid NOT NULL REFERENCES deals(id),
  version int NOT NULL,
  sender_user_id uuid NOT NULL REFERENCES users(id),
  sender_role text NOT NULL CHECK (sender_role IN ('business','creator')),
  terms jsonb NOT NULL,
  price bigint NOT NULL CHECK (price > 0),
  message text,
  status text NOT NULL CHECK (status IN ('active','superseded','accepted','declined','expired','withdrawn')),
  expires_at timestamptz NOT NULL,
  responded_at timestamptz,
  responded_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (deal_id, version)
);
-- Only one active version per deal, enforced by the database.
CREATE UNIQUE INDEX offer_versions_one_active ON offer_versions(deal_id) WHERE status = 'active';

CREATE OR REPLACE FUNCTION protect_offer_terms() RETURNS trigger AS $$
BEGIN
  IF NEW.terms IS DISTINCT FROM OLD.terms OR NEW.price IS DISTINCT FROM OLD.price
     OR NEW.sender_role IS DISTINCT FROM OLD.sender_role OR NEW.version IS DISTINCT FROM OLD.version THEN
    RAISE EXCEPTION 'Offer versions are immutable';
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER offer_versions_immutable BEFORE UPDATE ON offer_versions FOR EACH ROW EXECUTE FUNCTION protect_offer_terms();
CREATE TRIGGER offer_versions_no_delete BEFORE DELETE ON offer_versions FOR EACH ROW EXECUTE FUNCTION forbid_delete();

CREATE TABLE deal_deliverables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL REFERENCES deals(id),
  platform text NOT NULL,
  deliverable_type text NOT NULL,
  quantity int NOT NULL,
  max_duration_seconds int,
  delivery_mode text NOT NULL
);

CREATE TABLE deal_requirements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL REFERENCES deals(id),
  key text NOT NULL,
  label text NOT NULL,
  position int NOT NULL,
  UNIQUE (deal_id, key)
);

CREATE TABLE deal_activity_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL REFERENCES deals(id),
  actor_user_id uuid REFERENCES users(id),
  actor_role text NOT NULL,
  type text NOT NULL,
  from_status text,
  to_status text,
  description text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX deal_activity_by_deal ON deal_activity_events(deal_id, created_at);
CREATE TRIGGER deal_activity_no_delete BEFORE DELETE ON deal_activity_events FOR EACH ROW EXECUTE FUNCTION forbid_delete();

CREATE TABLE deal_content_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL REFERENCES deals(id),
  version int NOT NULL,
  submitted_by uuid NOT NULL REFERENCES users(id),
  caption text,
  platform text NOT NULL,
  note text,
  duration_seconds int,
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','platform_flagged','in_review','changes_requested','approved','superseded')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (deal_id, version)
);
CREATE OR REPLACE FUNCTION protect_submission() RETURNS trigger AS $$
BEGIN
  IF NEW.caption IS DISTINCT FROM OLD.caption OR NEW.version IS DISTINCT FROM OLD.version
     OR NEW.deal_id IS DISTINCT FROM OLD.deal_id OR NEW.note IS DISTINCT FROM OLD.note THEN
    RAISE EXCEPTION 'Content submissions are immutable; create a new version instead';
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER submissions_immutable BEFORE UPDATE ON deal_content_submissions FOR EACH ROW EXECUTE FUNCTION protect_submission();
CREATE TRIGGER submissions_no_delete BEFORE DELETE ON deal_content_submissions FOR EACH ROW EXECUTE FUNCTION forbid_delete();

CREATE TABLE deal_content_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL REFERENCES deal_content_submissions(id),
  upload_id uuid NOT NULL REFERENCES uploads(id),
  position int NOT NULL DEFAULT 0
);
CREATE TRIGGER content_files_no_delete BEFORE DELETE ON deal_content_files FOR EACH ROW EXECUTE FUNCTION forbid_delete();

CREATE TABLE deal_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL REFERENCES deals(id),
  submission_id uuid NOT NULL REFERENCES deal_content_submissions(id),
  reviewer_user_id uuid NOT NULL REFERENCES users(id),
  reviewer_role text NOT NULL CHECK (reviewer_role IN ('business','admin')),
  decision text NOT NULL CHECK (decision IN ('approve','request_changes','pass','flag','request_clarification')),
  checklist jsonb NOT NULL DEFAULT '{}',
  failed_items text[] NOT NULL DEFAULT '{}',
  comment text,
  timestamp_seconds int,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX deal_reviews_by_submission ON deal_reviews(submission_id);

CREATE TABLE deal_post_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL REFERENCES deals(id),
  url text NOT NULL,
  platform text NOT NULL,
  evidence_upload_ids uuid[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','confirmed','flagged')),
  review_comment text,
  reviewed_by uuid REFERENCES users(id),
  posted_at timestamptz,
  submitted_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);

CREATE TABLE deal_metrics_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL REFERENCES deals(id),
  views bigint, likes bigint, comments bigint, saves bigint, shares bigint,
  promo_code_uses bigint, link_clicks bigint,
  source text NOT NULL CHECK (source IN ('platform_api','creator_submitted','admin_verified')),
  evidence_upload_ids uuid[] NOT NULL DEFAULT '{}',
  submitted_by uuid REFERENCES users(id),
  verified_by uuid REFERENCES users(id),
  captured_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX deal_metrics_by_deal ON deal_metrics_snapshots(deal_id, captured_at DESC);

CREATE TABLE deal_ratings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL REFERENCES deals(id),
  rater_role text NOT NULL CHECK (rater_role IN ('business','creator')),
  rater_user_id uuid NOT NULL REFERENCES users(id),
  stars int NOT NULL CHECK (stars BETWEEN 1 AND 5),
  comment text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (deal_id, rater_role)
);

CREATE TABLE conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid UNIQUE REFERENCES deals(id),
  business_id uuid NOT NULL REFERENCES business_profiles(id),
  creator_id uuid NOT NULL REFERENCES creator_profiles(id),
  last_message_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES conversations(id),
  sender_user_id uuid REFERENCES users(id),
  sender_role text NOT NULL CHECK (sender_role IN ('business','creator','system','admin')),
  kind text NOT NULL CHECK (kind IN ('text','offer','system')),
  body text NOT NULL,
  offer_version_id uuid REFERENCES offer_versions(id),
  attachment_upload_ids uuid[] NOT NULL DEFAULT '{}',
  reported_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX messages_by_conversation ON messages(conversation_id, created_at DESC);

CREATE TABLE conversation_reads (
  conversation_id uuid NOT NULL REFERENCES conversations(id),
  user_id uuid NOT NULL REFERENCES users(id),
  last_read_at timestamptz NOT NULL,
  PRIMARY KEY (conversation_id, user_id)
);

CREATE TABLE reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_user_id uuid NOT NULL REFERENCES users(id),
  target_type text NOT NULL,
  target_id uuid NOT NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','actioned','dismissed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE user_blocks (
  blocker_user_id uuid NOT NULL REFERENCES users(id),
  blocked_user_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_user_id, blocked_user_id)
);

-- ============ Payments (append-only) ============
CREATE TABLE payment_customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES business_profiles(id),
  provider text NOT NULL,
  provider_customer_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_customer_id),
  UNIQUE (business_id, provider)
);

CREATE TABLE connected_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id uuid NOT NULL REFERENCES creator_profiles(id),
  provider text NOT NULL,
  provider_account_id text,
  status text NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started','not_available','pending','enabled','restricted')),
  requirements jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (creator_id, provider),
  UNIQUE (provider, provider_account_id)
);
CREATE TRIGGER connected_accounts_updated BEFORE UPDATE ON connected_accounts FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE fee_calculations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL REFERENCES deals(id),
  fee_mode text NOT NULL,
  commission_bps int NOT NULL,
  deal_price bigint NOT NULL,
  business_fee bigint NOT NULL,
  creator_fee bigint NOT NULL,
  business_discount bigint NOT NULL,
  creator_discount bigint NOT NULL,
  tax_amount bigint NOT NULL DEFAULT 0,
  business_total bigint NOT NULL,
  creator_payout bigint NOT NULL,
  platform_revenue bigint NOT NULL,
  currency char(3) NOT NULL DEFAULT 'AED',
  quote jsonb NOT NULL,
  settings_snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER fee_calculations_no_delete BEFORE DELETE ON fee_calculations FOR EACH ROW EXECUTE FUNCTION forbid_delete();

CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL REFERENCES deals(id),
  fee_calculation_id uuid NOT NULL REFERENCES fee_calculations(id),
  provider text NOT NULL,
  provider_reference text,
  provider_status text,
  status text NOT NULL,
  amount bigint NOT NULL CHECK (amount > 0),
  currency char(3) NOT NULL DEFAULT 'AED',
  idempotency_key text NOT NULL UNIQUE,
  checkout_url text,
  payer_user_id uuid NOT NULL REFERENCES users(id),
  succeeded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_reference)
);
CREATE TRIGGER payments_updated BEFORE UPDATE ON payments FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER payments_no_delete BEFORE DELETE ON payments FOR EACH ROW EXECUTE FUNCTION forbid_delete();
CREATE INDEX payments_by_deal ON payments(deal_id, created_at DESC);
-- At most one successful payment per deal.
CREATE UNIQUE INDEX payments_one_success ON payments(deal_id) WHERE status IN ('succeeded','partially_refunded','refunded');

CREATE OR REPLACE FUNCTION protect_payment_amount() RETURNS trigger AS $$
BEGIN
  IF NEW.amount IS DISTINCT FROM OLD.amount OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.deal_id IS DISTINCT FROM OLD.deal_id OR NEW.fee_calculation_id IS DISTINCT FROM OLD.fee_calculation_id THEN
    RAISE EXCEPTION 'Payment amounts are immutable; use refunds or adjustments';
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER payments_amount_immutable BEFORE UPDATE ON payments FOR EACH ROW EXECUTE FUNCTION protect_payment_amount();

CREATE TABLE payment_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL REFERENCES payments(id),
  status text NOT NULL,
  provider_status text,
  source text NOT NULL CHECK (source IN ('checkout_created','webhook','reconciliation','client_return')),
  detail jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER payment_attempts_no_delete BEFORE DELETE ON payment_attempts FOR EACH ROW EXECUTE FUNCTION forbid_delete();

CREATE TABLE provider_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  event_id text NOT NULL,
  type text NOT NULL,
  payload jsonb NOT NULL,
  signature_valid boolean NOT NULL,
  status text NOT NULL DEFAULT 'received' CHECK (status IN ('received','processed','failed','ignored')),
  error text,
  attempts int NOT NULL DEFAULT 0,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  UNIQUE (provider, event_id)
);
CREATE TRIGGER provider_events_no_delete BEFORE DELETE ON provider_events FOR EACH ROW EXECUTE FUNCTION forbid_delete();

CREATE TABLE refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL REFERENCES payments(id),
  deal_id uuid NOT NULL REFERENCES deals(id),
  amount bigint NOT NULL CHECK (amount > 0),
  currency char(3) NOT NULL DEFAULT 'AED',
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','succeeded','failed')),
  provider_reference text,
  idempotency_key text NOT NULL UNIQUE,
  actor_user_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER refunds_updated BEFORE UPDATE ON refunds FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER refunds_no_delete BEFORE DELETE ON refunds FOR EACH ROW EXECUTE FUNCTION forbid_delete();

CREATE TABLE payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL REFERENCES deals(id),
  creator_id uuid NOT NULL REFERENCES creator_profiles(id),
  amount bigint NOT NULL CHECK (amount > 0),
  currency char(3) NOT NULL DEFAULT 'AED',
  provider text NOT NULL,
  provider_reference text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','paid','failed','cancelled')),
  failure_reason text,
  idempotency_key text NOT NULL UNIQUE,
  initiated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER payouts_updated BEFORE UPDATE ON payouts FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER payouts_no_delete BEFORE DELETE ON payouts FOR EACH ROW EXECUTE FUNCTION forbid_delete();
CREATE UNIQUE INDEX payouts_one_active ON payouts(deal_id) WHERE status IN ('pending','processing','paid');

-- Append-only ledger. Each row is one movement against a logical account.
CREATE TABLE ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid REFERENCES deals(id),
  account text NOT NULL CHECK (account IN ('business_payment','platform_revenue','creator_payable','creator_paid','refund','tax_payable','adjustment')),
  direction text NOT NULL CHECK (direction IN ('debit','credit')),
  amount bigint NOT NULL CHECK (amount >= 0),
  currency char(3) NOT NULL DEFAULT 'AED',
  entry_type text NOT NULL,
  reference_type text NOT NULL,
  reference_id uuid NOT NULL,
  actor_user_id uuid REFERENCES users(id),
  source text NOT NULL,
  memo text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ledger_by_deal ON ledger_entries(deal_id, created_at);
CREATE OR REPLACE FUNCTION forbid_update() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'Rows in % are append-only', TG_TABLE_NAME; END; $$ LANGUAGE plpgsql;
CREATE TRIGGER ledger_no_update BEFORE UPDATE ON ledger_entries FOR EACH ROW EXECUTE FUNCTION forbid_update();
CREATE TRIGGER ledger_no_delete BEFORE DELETE ON ledger_entries FOR EACH ROW EXECUTE FUNCTION forbid_delete();

CREATE TABLE promotion_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  side text NOT NULL CHECK (side IN ('business','creator')),
  max_participants int NOT NULL,
  max_deals_per_participant int NOT NULL DEFAULT 1,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER promotion_campaigns_updated BEFORE UPDATE ON promotion_campaigns FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- One enrolment row per participant (counts toward max_participants).
CREATE TABLE promotion_enrolments (
  promotion_id uuid NOT NULL REFERENCES promotion_campaigns(id),
  participant_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (promotion_id, participant_id)
);

-- One redemption row per deal side, created only when the payment succeeds.
CREATE TABLE promotion_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  promotion_id uuid NOT NULL REFERENCES promotion_campaigns(id),
  participant_id uuid NOT NULL,
  deal_id uuid NOT NULL REFERENCES deals(id),
  amount_waived bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (promotion_id, deal_id)
);

-- ============ Disputes, support, admin ============
CREATE TABLE disputes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL REFERENCES deals(id),
  opened_by uuid NOT NULL REFERENCES users(id),
  opened_by_role text NOT NULL CHECK (opened_by_role IN ('business','creator')),
  reason text NOT NULL,
  description text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','under_review','resolved')),
  status_before text NOT NULL,
  admin_owner_id uuid REFERENCES users(id),
  outcome text,
  resolution text,
  refund_id uuid REFERENCES refunds(id),
  payout_id uuid REFERENCES payouts(id),
  resolved_by uuid REFERENCES users(id),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER disputes_updated BEFORE UPDATE ON disputes FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE UNIQUE INDEX disputes_one_open ON disputes(deal_id) WHERE status <> 'resolved';

CREATE TABLE dispute_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dispute_id uuid NOT NULL REFERENCES disputes(id),
  upload_id uuid NOT NULL REFERENCES uploads(id),
  submitted_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE SEQUENCE ticket_reference_seq START 5001;
CREATE TABLE support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE DEFAULT ('T-' || nextval('ticket_reference_seq')),
  requester_user_id uuid NOT NULL REFERENCES users(id),
  deal_id uuid REFERENCES deals(id),
  subject text NOT NULL,
  category text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','pending_user','escalated','closed')),
  assignee_user_id uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER support_tickets_updated BEFORE UPDATE ON support_tickets FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES support_tickets(id),
  author_user_id uuid NOT NULL REFERENCES users(id),
  author_role text NOT NULL,
  body text NOT NULL,
  internal boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE help_articles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  category text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER help_articles_updated BEFORE UPDATE ON help_articles FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE admin_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_user_id uuid NOT NULL REFERENCES users(id),
  subject_type text NOT NULL,
  subject_id uuid NOT NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_notes_subject ON admin_notes(subject_type, subject_id);

CREATE TABLE audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid REFERENCES users(id),
  actor_role text NOT NULL,
  action text NOT NULL,
  subject_type text NOT NULL,
  subject_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}',
  ip text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_recent ON audit_logs(created_at DESC);
CREATE INDEX audit_logs_subject ON audit_logs(subject_type, subject_id);
CREATE TRIGGER audit_logs_no_update BEFORE UPDATE ON audit_logs FOR EACH ROW EXECUTE FUNCTION forbid_update();
CREATE TRIGGER audit_logs_no_delete BEFORE DELETE ON audit_logs FOR EACH ROW EXECUTE FUNCTION forbid_delete();

CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  type text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  deal_id uuid REFERENCES deals(id),
  read_at timestamptz,
  push_status text NOT NULL DEFAULT 'not_sent' CHECK (push_status IN ('not_sent','sent','failed','disabled','no_token')),
  email_status text NOT NULL DEFAULT 'not_sent' CHECK (email_status IN ('not_sent','sent','failed','disabled')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_by_user ON notifications(user_id, created_at DESC);

CREATE TABLE notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES users(id),
  push jsonb NOT NULL DEFAULT '{}',
  email jsonb NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE push_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE,
  platform text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notification_templates (
  type text PRIMARY KEY,
  title text NOT NULL,
  body text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE feature_flags (
  key text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  description text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE platform_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE product_events (
  id bigserial PRIMARY KEY,
  name text NOT NULL,
  -- Pseudonymous: HMAC of the user id, never the raw id/email.
  subject_hash text,
  properties jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX product_events_name ON product_events(name, created_at);
