-- Help assistant: a chat in the Help tab that answers from the help articles and the person's own
-- account. It never takes actions on money, payouts or disputes.

CREATE TABLE assistant_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user','assistant')),
  content text NOT NULL,
  -- How an assistant reply was produced. Null for the person's own messages.
  method text CHECK (method IN ('help_articles','ai')),
  -- [{slug, title}] help articles the reply is based on.
  sources jsonb NOT NULL DEFAULT '[]',
  -- The reply suggests talking to the support team.
  needs_human boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX assistant_messages_by_user ON assistant_messages(user_id, created_at DESC);

INSERT INTO platform_settings (key, value) VALUES ('assistant', '{"aiAnswers": false}')
ON CONFLICT (key) DO NOTHING;

-- The fee is now included in the agreed price (migration 0006); bring the article in line.
UPDATE help_articles SET body = 'The platform fee is included in the agreed price. A business pays the agreed price and nothing is added at checkout. The creator receives the agreed price minus the fee. The exact fee and what the creator receives are shown on every offer and at checkout before anyone commits. Eligible early accounts may have the fee waived; the breakdown shows this.'
 WHERE slug = 'fees';

UPDATE help_articles SET body = 'When a business approves your work (and confirms the live post, for posted deliverables), the deal moves to your Wallet. There is a short hold, usually one day, and the Wallet shows the date cash out opens. After that you tap Cash out and our payment partner sends the money to your bank account. You need a payout account set up and your identity verified first. Bank transfer times depend on our payment partner and your bank. Live payments are not yet enabled; the app currently runs in sandbox mode and no real money moves.'
 WHERE slug = 'payouts';

INSERT INTO help_articles (slug, category, title, body) VALUES
  ('find-my-match', 'offers', 'Find my match: getting influencer recommendations',
   'On Discover, tap Find my match. Describe what you are promoting, enter your total budget, how many influencers you want and who you want to reach: locals, expats, tourists or everyone. You get up to ten creators, best fit first, with the reasons for each, plus a suggested plan that fits inside your budget. The ranking follows fixed rules: what the creator posts, who follows them, their price against your budget, and engagement. A match score shows fit with your brief; it is not a promise of results. Nothing is booked until you send an offer.'),
  ('target-market', 'offers', 'Reaching locals, expats or tourists',
   'Creators say who mostly follows them: locals (Emiratis), expats living in the UAE, or tourists and visitors. When you choose a target market in Find my match, creators whose followers match are ranked higher. This is the creator''s own description of their audience and is not verified by us. Creators set it in their profile under "Who mostly follows you?".'),
  ('recommended-for-you', 'creator_profiles', 'Recommended for you: businesses that fit your content',
   'The For you tab starts with businesses that match what you post, the platforms you use and the audience you described. Tap "I am interested" to let a business know. They get one notification and can then view your profile and send you an offer. Saying you are interested does not create a deal. To get better recommendations, keep your niches, platforms and "Who mostly follows you?" up to date in your profile.'),
  ('wallet', 'payouts', 'Your Wallet explained',
   'The Wallet shows what you have earned and where it is. "Ready to cash out" is money you can send to your bank now. "Coming" is work in progress or approved work still in its short hold. "On its way" is being sent by our payment partner. "Paid" has reached your bank. All amounts are what you receive after the platform fee. Our payment partner holds each payment until it is paid to your bank account.'),
  ('content-checks', 'content', 'Why was my video declined automatically?',
   'When you submit content, the app checks it against what you agreed in the offer: the tags, hashtags, offer code and disclosure in the caption, the platform, and the video length. If one of these is missing or wrong, the content is sent back to you with a short report of what to change, and no revision is used. Fix the points in the report and submit again. Spelling notes are advice only unless the platform has made them required. Whether the content is good is always decided by the business, not by the automatic checks.'),
  ('business-verification', 'account', 'Business verification and trade licence',
   'Before a business can pay for a deal, our team checks its legal details. Open your account, then Business verification, and provide the legal name on your trade licence, the licence number, issuing authority and expiry date, the authorised signatory, and a copy of the licence. A tax registration number is optional. Our team reviews it and you get a notification with the result. You can browse, search and send offers while you wait.'),
  ('creator-identity', 'account', 'Identity checks and licences for creators',
   'Before a payout can start, our team verifies your identity. Open Profile, then Identity and licences, and provide your legal name, date of birth, whether you are a UAE resident, and a copy of your Emirates ID or passport. You must be an adult. You can also add an advertiser permit or freelance licence if you have one. Rules on permits for paid content in the UAE can change; check the current requirements with the relevant authority or your own adviser.'),
  ('uae-pass', 'account', 'Signing in with UAE PASS',
   'UAE PASS sign-in is built into the app but is only switched on once UAE PASS has approved the platform. Until then the option is hidden or shown as not available, and you sign in with your email and password.'),
  ('results', 'content', 'Seeing how your posts performed',
   'Businesses open the Stats tab to see each influencer who posted, with views, likes, comments, saves, engagement and cost per 1,000 views. Tap a row for every post. Creators see the same for each business under Wallet, My results. The numbers are added by the creator with a screenshot after the post goes live, and are labelled as creator provided unless our team has verified them.'),
  ('revisions', 'content', 'How revisions work',
   'Each offer states how many revisions are included. When a business asks for changes, one revision is used and the creator submits a new version. When the included revisions run out, the business can approve the content, or either side can contact support or open a dispute. Content sent back by the automatic checks does not use a revision.'),
  ('refunds-and-cancelling', 'payments', 'Cancelling a deal and refunds',
   'Before payment, either side can decline or let an offer expire and nothing is charged. After payment, refunds are not automatic: they are decided by our team under the refund policy, usually after a dispute or a support request. The assistant cannot approve or promise a refund. Contact support with the deal reference and what happened.'),
  ('messages-and-notifications', 'account', 'Messages and notifications',
   'Each deal has its own conversation between the business and the creator; open the deal and tap Messages. Keep agreements inside the offer so they are part of the deal. The bell at the top shows notifications such as new offers, payments, content to review and verification results.'),
  ('sandbox', 'payments', 'What does sandbox mode mean?',
   'While the app shows a sandbox label, payments go through a test payment provider and no real money moves. Deals, checks and payouts behave the way they will with live payments, so you can try the full flow safely.')
ON CONFLICT (slug) DO NOTHING;
