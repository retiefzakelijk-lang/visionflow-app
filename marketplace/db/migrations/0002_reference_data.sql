-- Reference data and default platform settings. Safe to run in every environment.
-- Business decisions (fees, promotions, review windows) are admin-editable in the console.

INSERT INTO categories (slug, name, position) VALUES
  ('food', 'Food and dining', 1),
  ('beauty', 'Beauty', 2),
  ('fitness', 'Fitness', 3),
  ('fashion', 'Fashion', 4),
  ('lifestyle', 'Lifestyle', 5),
  ('hospitality', 'Travel and hospitality', 6),
  ('events', 'Events', 7),
  ('technology', 'Technology', 8),
  ('ugc', 'UGC / product content', 9)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO cities (emirate, name) VALUES
  ('Dubai', 'Dubai'), ('Abu Dhabi', 'Abu Dhabi'), ('Abu Dhabi', 'Al Ain'), ('Sharjah', 'Sharjah'),
  ('Ajman', 'Ajman'), ('Ras Al Khaimah', 'Ras Al Khaimah'), ('Fujairah', 'Fujairah'), ('Umm Al Quwain', 'Umm Al Quwain')
ON CONFLICT DO NOTHING;

INSERT INTO platform_settings (key, value) VALUES
  ('fees', '{"mode":"business_pays_fee","commissionBps":800,"splitBusinessShareBps":5000,"minCommissionBps":500,"maxCommissionBps":1000,"minDealPrice":10000,"maxDealPrice":50000000,"tax":{"enabled":false,"rateBps":0,"label":"VAT"}}'),
  ('review_workflow', '{"businessReviewWindowHours":72,"reminderHours":[24,48],"autoApproveEnabled":false,"platformPreReviewRequired":false,"offerExpiryHours":72}'),
  ('brand', '{"name":"Creator Marketplace","supportEmail":"support@example.com","primaryColor":"#102B46","accentColor":"#FF6B52"}'),
  ('legal', '{"termsUrl":"https://example.com/terms","privacyUrl":"https://example.com/privacy","refundPolicyUrl":"https://example.com/refunds","disclosureGuidance":"Pending written UAE legal advice. Do not treat as legal guidance.","permitRequirement":"configurable"}'),
  ('compliance', '{"requirePermitForActivation":false,"showPermitStatusPublicly":true,"requireBusinessReviewBeforeOffers":false}')
ON CONFLICT (key) DO NOTHING;

INSERT INTO feature_flags (key, enabled, description) VALUES
  ('campaign_briefs', true, 'Businesses can publish campaign briefs and creators can apply'),
  ('negotiation', true, 'Businesses can propose a price different from the package price'),
  ('apple_pay', false, 'Offer Apple Pay when the provider and device support it'),
  ('google_pay', false, 'Offer Google Pay when the provider and device support it'),
  ('ai_help_bot', false, 'Later phase: AI answers from approved help content only'),
  ('arabic_ui', false, 'Do not enable until every screen, email and notification is translated and tested')
ON CONFLICT (key) DO NOTHING;

INSERT INTO notification_templates (type, title, body) VALUES
  ('offer_new', 'New offer', '{{counterpart}} sent you an offer for {{deliverable}}.'),
  ('offer_countered', 'Counter-offer received', '{{counterpart}} proposed new terms for {{reference}}.'),
  ('offer_accepted', 'Offer accepted', '{{counterpart}} accepted the terms for {{reference}}.'),
  ('offer_declined', 'Offer declined', '{{counterpart}} declined the offer for {{reference}}.'),
  ('payment_confirmed', 'Payment confirmed', 'Our payment partner confirmed payment for {{reference}}.'),
  ('work_started', 'Work started', '{{counterpart}} started work on {{reference}}.'),
  ('content_submitted', 'Content submitted', '{{counterpart}} submitted content for {{reference}}.'),
  ('revision_requested', 'Changes requested', '{{counterpart}} requested changes on {{reference}}.'),
  ('content_approved', 'Content approved', '{{counterpart}} approved your content for {{reference}}.'),
  ('post_submitted', 'Live post submitted', '{{counterpart}} submitted the live post link for {{reference}}.'),
  ('post_confirmed', 'Live post confirmed', '{{counterpart}} confirmed the live post for {{reference}}.'),
  ('payout_initiated', 'Payout initiated', 'The payout for {{reference}} was sent to our payment partner.'),
  ('payout_completed', 'Payout completed', 'The payout for {{reference}} was confirmed by our payment partner.'),
  ('deadline_reminder', 'Deadline reminder', '{{reference}} is due soon.'),
  ('dispute_opened', 'Dispute opened', 'A dispute was opened on {{reference}}. Automated payments are paused.'),
  ('dispute_resolved', 'Dispute resolved', 'The dispute on {{reference}} was resolved.'),
  ('support_reply', 'Support replied', 'There is a new reply on ticket {{reference}}.'),
  ('profile_reviewed', 'Profile reviewed', 'Your profile review is complete.'),
  ('application_received', 'New application', '{{counterpart}} applied to {{campaign}}.'),
  ('message_new', 'New message', '{{counterpart}} sent you a message.')
ON CONFLICT (type) DO NOTHING;

INSERT INTO help_articles (slug, category, title, body) VALUES
  ('create-account', 'account', 'Creating and verifying your account',
   'Choose whether you are a business or a creator, enter your details and verify your email with the 6-digit code we send you. You can edit your profile at any time from the Profile tab.'),
  ('creator-profile-review', 'creator_profiles', 'How creator profile review works',
   'When you submit your profile, our team checks it before it appears in search. Metrics you enter are labelled "Creator provided" until our team verifies them against the evidence you upload. You will be notified when the review is complete.'),
  ('sending-offers', 'offers', 'Sending, countering and accepting offers',
   'An offer describes exactly what will be delivered, by when, how many revisions are included, usage rights and the price. Either side can counter with new terms. Each counter creates a new version; only the latest version can be accepted. A deal is agreed only when both sides have accepted the same final terms.'),
  ('how-payment-works', 'payments', 'How payment works',
   'Payments are processed by our payment partner, not held by us. You are charged only when you complete checkout for an agreed deal. Your deal is marked as paid only after our payment partner confirms the payment. Live payments are not yet enabled; the app currently runs in sandbox mode and no real money moves.'),
  ('fees', 'payments', 'Platform fees',
   'The platform fee and who pays it are shown on every offer and at checkout before you pay. There are no hidden fees. Eligible early accounts may have the fee waived; the checkout shows this as a separate line.'),
  ('reviewing-content', 'content', 'Reviewing content and requesting changes',
   'Review submitted content against the checklist generated from your brief. You can approve it or request changes, up to the number of revisions agreed in the deal. Every version is kept.'),
  ('payouts', 'payouts', 'When creators get paid',
   'Payouts are initiated after content is approved, the live post is confirmed (for posted deliverables), and our team has checked the release conditions. Payout timing depends on our payment partner. Payouts cannot be activated until your payout setup is complete.'),
  ('disputes', 'disputes', 'Opening a dispute',
   'If something goes wrong after payment, open a dispute from the deal screen. Automated payments are paused while our team reviews the evidence from both sides. A person, not an automated system, decides every dispute.')
ON CONFLICT (slug) DO NOTHING;
