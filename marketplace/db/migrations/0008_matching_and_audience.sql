-- Match assistant, "Recommended for you" and target markets.

-- Who mostly follows a creator. Declared by the creator; shown as creator-submitted.
ALTER TABLE creator_profiles
  ADD COLUMN audience_groups text[] NOT NULL DEFAULT '{}'
  CHECK (audience_groups <@ ARRAY['locals','expats','tourists']::text[]);

-- Who a business usually wants to reach.
ALTER TABLE business_profiles
  ADD COLUMN target_market text CHECK (target_market IN ('locals','expats','tourists','everyone'));

-- Each brief a business gives the match assistant, with how it was read and what was recommended.
CREATE TABLE match_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid REFERENCES business_profiles(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL REFERENCES users(id),
  brief text NOT NULL,
  budget bigint CHECK (budget IS NULL OR budget > 0),
  creators_wanted int NOT NULL DEFAULT 1 CHECK (creators_wanted BETWEEN 1 AND 10),
  target_market text NOT NULL CHECK (target_market IN ('locals','expats','tourists','everyone')),
  platform text,
  emirate text,
  -- How the brief was read: categories, keywords, and whether an AI model helped read it.
  parsed jsonb NOT NULL,
  method text NOT NULL CHECK (method IN ('rules','ai_assisted')),
  -- [{creatorId, score}] in the order shown.
  results jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX match_requests_by_business ON match_requests(business_id, created_at DESC);

-- A creator telling a recommended business they would like to work together.
CREATE TABLE creator_interests (
  creator_id uuid NOT NULL REFERENCES creator_profiles(id) ON DELETE CASCADE,
  business_id uuid NOT NULL REFERENCES business_profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (creator_id, business_id)
);
CREATE INDEX creator_interests_by_business ON creator_interests(business_id, created_at DESC);

INSERT INTO platform_settings (key, value) VALUES ('matching', '{"aiBriefReading": false}')
ON CONFLICT (key) DO NOTHING;

INSERT INTO notification_templates (type, title, body)
VALUES ('creator_interested', 'A creator is interested', '{{creator}} would like to work with {{business}}. Open Discover to see their profile.')
ON CONFLICT (type) DO NOTHING;
