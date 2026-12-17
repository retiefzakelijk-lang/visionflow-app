-- Automated content checks, creator cash-out hold and post-link checks.
--
-- 1. Each content submission stores the automated check report that ran when it was submitted
--    (rule results + spelling). A submission that fails an objective rule is recorded as
--    'auto_declined' and never reaches the business, so it does not use a revision.
-- 2. Optional AI advisory notes are stored separately and never decide anything.
-- 3. After approval (UGC) or a confirmed live post (posted), the deal can move to payout_pending
--    with payout_available_at set; the creator can cash out from that time.

ALTER TABLE deal_content_submissions DROP CONSTRAINT IF EXISTS deal_content_submissions_status_check;
ALTER TABLE deal_content_submissions ADD CONSTRAINT deal_content_submissions_status_check
  CHECK (status IN ('submitted','platform_flagged','in_review','changes_requested','approved','superseded','auto_declined'));

ALTER TABLE deal_content_submissions
  ADD COLUMN automated_check jsonb,
  ADD COLUMN ai_advisory jsonb,
  ADD COLUMN ai_advisory_status text NOT NULL DEFAULT 'not_requested'
    CHECK (ai_advisory_status IN ('not_requested','pending','done','failed','not_configured'));

ALTER TABLE deals ADD COLUMN payout_available_at timestamptz;

ALTER TABLE deal_post_links ADD COLUMN link_check jsonb;

INSERT INTO platform_settings (key, value) VALUES
  ('content_checks', '{"autoDeclineOnRuleFailures": true, "spellCheck": true, "blockOnSpelling": false, "aiAdvisory": false}'),
  ('payout_release', '{"creatorCashOut": true, "holdDays": 1}')
ON CONFLICT (key) DO NOTHING;

UPDATE notification_templates SET title = 'Video approved', body = '{{counterpart}} approved your content for {{reference}}.' WHERE type = 'content_approved';
INSERT INTO notification_templates (type, title, body) VALUES
  ('content_declined', 'Video declined', 'Your content for {{reference}} needs changes before it goes to the business: {{summary}}'),
  ('cash_out_available', 'Cash out available', 'Your earnings for {{reference}} are ready to cash out.')
ON CONFLICT (type) DO UPDATE SET title = EXCLUDED.title, body = EXCLUDED.body;
