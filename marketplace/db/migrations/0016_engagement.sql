-- Match pushes and marketing email: what was sent, so frequency limits and repeats are enforced.
INSERT INTO notification_templates (type, title, body)
VALUES ('perfect_match', 'A business fits what you post', '{{name}} looks like a strong match. {{reason}}')
ON CONFLICT (type) DO NOTHING;

CREATE TABLE marketing_sends (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sent_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX marketing_sends_user ON marketing_sends(user_id, sent_at DESC);

CREATE TABLE match_pushes (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  business_id uuid NOT NULL REFERENCES business_profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, business_id)
);
CREATE INDEX match_pushes_user_time ON match_pushes(user_id, created_at DESC);
