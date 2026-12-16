# CREATOR MARKETPLACE — MASTER PRODUCT & ENGINEERING SPECIFICATION
## Claude Code Build Brief | UAE-first Influencer-to-Business Marketplace

**Document purpose:** This is the source of truth for designing and building the first production-quality version of the product described in the supplied *Influencer App Prototype.pdf* and *Influencer Marketplace Business Plan.pdf*.

**Product category:** Two-sided creator / influencer marketplace  
**Initial market:** Dubai and the United Arab Emirates  
**Primary currency:** AED  
**Initial languages:** English first; architecture must be Arabic-ready (RTL)  
**Platforms:** iOS and Android customer app; responsive web admin console  
**Working product name:** Use `Creator Marketplace` as a temporary name. Keep the brand name, logo, colors, support details and legal copy configurable. Do not invent a final brand identity.

---

# 0. INSTRUCTIONS TO CLAUDE CODE — READ FIRST

You are the lead product engineer, senior mobile engineer, backend engineer, database architect, QA engineer and product designer for this project.

Your task is to build a real, maintainable application — not a static prototype, not a landing page, and not a collection of disconnected mock screens.

## 0.1 Required working method

1. Inspect the existing repository before changing anything. Preserve useful code and conventions.
2. If the repository is empty, scaffold the application using the stack in section 18.
3. Create and maintain:
   - `README.md`
   - `CLAUDE.md`
   - `docs/PRODUCT_SPEC.md` (this specification)
   - `docs/ARCHITECTURE.md`
   - `docs/DATABASE.md`
   - `docs/PAYMENTS_AND_COMPLIANCE.md`
   - `docs/QA_CHECKLIST.md`
   - `.env.example`
4. Work in small, verifiable milestones. Do not try to generate the entire application in one giant file.
5. Build the shared design system before building screens.
6. Build the complete happy path first, then error states, empty states, permissions and edge cases.
7. Use real persistence and real authentication architecture. Do not simulate a successful payment by changing a status in the client.
8. All financial calculations must be performed and validated on the server. Never trust a price, fee or payout amount sent by the client.
9. All payment-provider events must be verified server-side and processed idempotently.
10. Add automated tests for critical business rules and state transitions.
11. Do not claim an integration is live if credentials, provider approval or API access are missing. Use an explicitly labelled sandbox/demo mode.
12. Never store secret keys in mobile code, web client code, Git or public environment variables.
13. Do not use fake creator metrics presented as verified facts. Seed/demo records must be visibly marked as sample data.
14. Do not use AI-generated filler copy, random gradients, excessive glass effects, emoji icons or generic template styling. The UI should feel like a carefully designed commercial product.
15. If a requirement is legally, financially or technically unresolved, implement a safe configurable boundary and document the decision. Do not silently invent a legal answer.

## 0.2 Execution expectations

At the beginning:
- Inspect files and package manager.
- Identify existing framework, dependencies, routes and tests.
- Present a concise implementation plan.
- Then begin implementation without waiting for approval unless a genuinely blocking decision is required.

At the end of each milestone:
- Run lint, type-check and relevant tests.
- Fix errors before moving on.
- Report what works, what is mocked, what needs credentials and what remains.

Do not stop after creating a plan or a visual mockup. Continue until the runnable MVP is implemented.

## 0.3 Definition of a real feature

A feature is not complete merely because a button exists. It is complete only when:
- The user can perform the action.
- The input is validated.
- The server authorizes the action.
- Data persists correctly.
- Other relevant users see the resulting state.
- Loading, success, failure and empty states are handled.
- Critical paths have tests.

---

# 1. PRODUCT VISION

Build a UAE-first marketplace that connects businesses with influencers, content creators and UGC creators.

Businesses discover creators, compare audience information and prices, send offers, negotiate deliverables, pay through an approved payment provider, review content and track results.

Creators create a professional profile, list their services and prices, receive offers, negotiate, upload content, publish the agreed post and receive payout through the approved provider after the deal requirements are met.

The marketplace earns a configurable commission on completed deals.

## 1.1 Core value proposition

**For businesses**
- Find suitable local creators without hiring an agency.
- See creator niches, audience, sample content and prices.
- Agree on exactly what will be delivered.
- See the full checkout total before paying.
- Use a protected, traceable deal workflow.
- Review submitted content and request agreed revisions.
- Track post performance, promo-code uses and link clicks.

**For creators**
- Get discovered by UAE businesses.
- Set their own prices.
- Receive clear briefs and deadlines.
- Know their expected payout before accepting.
- Keep deal conversations and files in one place.
- Submit content and receive structured feedback.
- See payment status and performance statistics.

## 1.2 Product principles

1. Trust before growth.
2. Transparent prices and fees.
3. Simple workflows for small businesses.
4. Creators control their rates and deliverables.
5. No payment status may be faked.
6. Human review before automated content moderation in version one.
7. Mobile-first customer experience.
8. Professional, calm, premium visual language.
9. No dark patterns or hidden checkout fees.
10. Legal and payment compliance must be resolved before real-money launch.

## 1.3 Initial launch scope

Launch in Dubai first, then support the wider UAE through location filters and configuration.

Initial creator categories:
- Food and dining
- Beauty
- Fitness
- Fashion
- Lifestyle
- Travel and hospitality
- Events
- Technology
- UGC / product content

Initial social channels:
- Instagram
- TikTok
- YouTube

Do not promise automatic social analytics until official platform access is implemented and approved. Version one may use creator-submitted post links and screenshots, clearly labelled as creator-submitted.

---

# 2. RESEARCH-LED PRODUCT DIRECTION

The supplied prototype establishes the core screens:
- Creator discovery
- Offer to creator
- Secure payment
- Video review
- Video statistics
- Help
- Business dashboard

The supplied business plan establishes:
- Two account types and onboarding flows
- Creator metrics and verification
- Business invitations and creator applications
- Negotiation with offers and counter-offers
- Deal-specific deliverables, deadline and revisions
- Payment through a provider
- Content upload and review
- Payout after approval and live post confirmation
- Ratings and disputes
- Internal admin queue
- Future AI pre-checks, reports, Arabic, WhatsApp and advanced campaign tools

Public competitor product information was reviewed for product patterns:
- CreatorMarket: UAE-local discovery, creator categories, platform/audience/location/budget filters, visible packages and booking.
- Collabstr: creator packages, campaign applications, offer negotiation, checkout, held funds during delivery, revisions, disputes and approval-based release.
- Aspire: campaign management, creator relationships, workflow stages, content approvals, reporting and usage-rights context.

Use these as workflow references, not as permission to copy proprietary UI, branding, wording or assets. Create an original visual identity.

Product design conclusion:
- Consumer app should be as easy as a modern booking/commerce app.
- Business desktop dashboard should be data-dense but calm.
- Checkout must show every amount and explain when funds can be released.
- The deal detail screen is the operational centre of the product.
- Every status should have a plain-language explanation and next action.

---

# 3. USER TYPES, ROLES AND PERMISSIONS

## 3.1 Guest
Can:
- View marketing/onboarding screens.
- Choose account type.
- Register or log in.

Cannot:
- Browse full private creator information.
- Message, negotiate, book or pay.

## 3.2 Business user
A business account represents a company, shop, venue or advertiser.

Can:
- Create and edit a business profile.
- Search and filter creator profiles.
- View approved creator profile information.
- Save/favourite creators.
- Send invitations and offers.
- Create campaign briefs.
- Receive creator applications.
- Negotiate deal terms.
- Pay for an agreed deal, when payment is enabled.
- Upload campaign assets and briefs.
- Review content and request revisions.
- Approve content and confirm live post details.
- Open a dispute.
- View deal analytics and invoices/receipts where available.
- Rate creators after completion.

Business team roles for later support:
- Owner
- Admin
- Campaign manager
- Finance viewer

For MVP, implement one owner per business, but design database permissions so team roles can be added.

## 3.3 Creator / influencer
Can:
- Create and edit a creator profile.
- Add niches, location, platforms, audience metrics and portfolio.
- Add packages and rates.
- Submit verification information.
- Submit advertiser permit information where required.
- Browse public briefs.
- Apply to campaigns.
- Receive and respond to offers.
- Accept, decline or counter-offer.
- Upload deliverables.
- Submit post URL and supporting evidence.
- View deal status, payout status and analytics.
- Open a dispute.
- Rate a business after a completed deal.

## 3.4 Platform administrator
Can:
- Review business and creator profiles.
- Review permit evidence and verification submissions.
- Approve, reject or request more information.
- View all deals and payment events.
- Review content and reported content.
- Handle disputes.
- Pause accounts and investigate fraud.
- Manage fee settings and promotional eligibility.
- View audit logs.
- Manage support tickets.
- Configure categories, cities, help content and notification templates.

Admin actions must be permission-checked and logged.

## 3.5 Support agent
Can:
- View assigned support tickets.
- View the related deal and non-sensitive status details.
- Send messages.
- Escalate payment, legal or dispute issues.
- Cannot independently release or refund money unless granted a separate permission.

---

# 4. INFORMATION ARCHITECTURE

## 4.1 Customer mobile app navigation

Use role-specific bottom navigation.

### Business navigation
1. Discover
2. Deals
3. Stats
4. Help
5. Profile (accessible from avatar/settings; may be a tab if it improves usability)

The supplied prototype uses Discover, Deals, Stats and Help. Preserve this simple four-tab structure where possible. Put account settings under the profile/avatar menu.

### Creator navigation
1. Opportunities
2. Deals
3. Earnings
4. Help
5. Profile

Do not show a business-only dashboard to creators.

## 4.2 Admin web navigation
- Overview
- Users
  - Businesses
  - Creators
  - Verification queue
  - Permit review
- Marketplace
  - Campaign briefs
  - Applications
- Deals
- Content review
- Payments
- Payouts
- Disputes
- Support
- Analytics
- Settings
  - Commission
  - Free-tier rules
  - Categories
  - Cities
  - Notification templates
  - Legal copy
  - Feature flags
- Audit log

---

# 5. DESIGN SYSTEM AND VISUAL DIRECTION

## 5.1 Overall visual style

The app should look like a credible, funded marketplace product:
- Minimal, clean and structured.
- Warm off-white background rather than pure white everywhere.
- Deep navy as the main brand colour.
- Coral/orange as a restrained accent.
- Muted grey typography and borders.
- Green only for success/verified/paid states.
- Amber for waiting or attention-required states.
- Red only for errors, rejected or destructive actions.

Suggested initial tokens (all configurable):
- `navy-900`: `#102B46`
- `navy-800`: `#173B5E`
- `coral-500`: `#FF6B52`
- `cream-50`: `#FAF7F0`
- `surface`: `#FFFFFF`
- `text-primary`: `#1D2935`
- `text-secondary`: `#687581`
- `border`: `#E8E3DA`
- `success`: `#1D8065`
- `warning`: `#B7791F`
- `danger`: `#C44747`

These are starting tokens, not a finished logo or final brand identity.

## 5.2 Typography
- Use a highly legible modern sans-serif.
- Use one type family with clear weights.
- Screen titles: 26–32 px equivalent on mobile.
- Section headings: 18–22 px.
- Body: 14–16 px.
- Metadata: 12–13 px.
- Avoid oversized text on every screen.
- Support dynamic type / accessibility font scaling.

## 5.3 Layout
- 8-point spacing system.
- Mobile horizontal margins: 20–24 px.
- Cards: 14–18 px corner radius.
- Buttons: 12–16 px corner radius; consistent height.
- Avoid excessive shadows. Prefer subtle borders and a light elevation only for overlays.
- Keep important actions in thumb reach.
- Use skeleton loaders rather than spinners for content lists.
- Use bottom sheets for quick filters and small contextual actions.
- Use full-screen pages for complex forms, checkout and deal review.

## 5.4 Buttons
Primary:
- Navy fill, white text.
- One primary CTA per screen.
- Clear verb phrase: “Send offer”, “Continue to payment”, “Approve content”.

Secondary:
- White or transparent fill with border.
- Navy text.

Destructive:
- Red text or restrained red treatment.
- Confirmation required for irreversible actions.

Disabled:
- Visible but clearly disabled.
- Explain missing requirement where useful.

## 5.5 Cards
Creator card should include:
- Avatar/photo.
- Creator name and optional verified badge.
- Primary niche and city.
- Platform icons/labels.
- Followers.
- Average views.
- Engagement rate.
- UAE audience percentage when verified or submitted.
- Starting price / package price.
- “View profile” or “View offer”.

Never cram all possible metrics into a tiny card. Use a clear hierarchy.

## 5.6 Icons and imagery
- Use one consistent icon set, e.g. Lucide.
- Do not use emoji as core interface icons.
- Use creator-uploaded portfolio images with permission.
- Provide image placeholders and initials avatars.
- Optimise images and use signed URLs for private media.
- No copyrighted competitor screenshots or copied brand assets.

## 5.7 Accessibility and localisation
- WCAG AA contrast target.
- Accessible labels for screen readers.
- Touch targets ideally 44x44 points or larger.
- Keyboard navigation in web admin.
- Dates, currency and number formatting through locale-aware utilities.
- Prepare all layouts for Arabic RTL, but do not claim Arabic support until every screen, validation message, email and notification is translated and tested.

---

# 6. COMPLETE USER JOURNEYS

## 6.1 Business onboarding

### Screen B1 — Welcome
Headline: “Find the right creators for your business.”
Subtext: “Discover local creators, agree on clear deliverables and manage collaborations in one place.”
Actions:
- “Continue as a business”
- “Continue as a creator”
- “Log in”

### Screen B2 — Create account
Fields:
- Full name
- Work email
- Password
- Confirm password
- Country code and mobile number (phone verification can follow)
- Checkbox to accept Terms and Privacy Policy
- Optional marketing consent, unchecked by default

Actions:
- Create account
- Continue with Apple / Google if implemented securely

Validation:
- Valid email format.
- Password policy.
- Password confirmation.
- Terms acceptance required.
- Rate limit registration and verification requests.

### Screen B3 — Verify email / phone
- Six-digit OTP input.
- Resend code with cooldown.
- Clear expiry and error state.
- Do not expose whether an arbitrary email is registered.

### Screen B4 — Business details
Fields:
- Business / brand name
- Business type
- Category
- Short description
- Website (optional)
- Instagram / TikTok account (optional)
- Country
- Emirate / city
- Area
- Business email
- Business phone
- Logo
- Trade licence information / document if required by operational policy

### Screen B5 — Campaign preferences
- Main marketing goal: awareness, content creation, visits, sales, launch/event, other.
- Preferred categories.
- Typical budget range.
- Preferred creator platforms.
- Preferred city/coverage.
- Save and continue.

### Screen B6 — Onboarding complete
- Explain that the profile can be edited later.
- CTA: “Discover creators”.

Business account status:
- `incomplete`
- `pending_review`
- `active`
- `restricted`
- `suspended`

Do not block basic profile setup because a review is pending unless required by compliance policy. Restrict high-risk actions until approved.

## 6.2 Creator onboarding

### Screen C1 — Welcome
Headline: “Turn your content into paid collaborations.”
Explain that creators set their own rates and can receive offers from UAE businesses.

### Screen C2 — Account details
Same secure account creation flow, role = creator.

### Screen C3 — Creator identity/profile
Fields:
- Display name
- Legal name (private; only collect if necessary)
- Profile photo
- Bio
- Primary city / emirate
- Country
- Languages
- Creator categories/niches
- Email and phone verification

### Screen C4 — Social platforms
Allow one or more:
- Instagram handle and profile URL
- TikTok handle and profile URL
- YouTube channel URL

For each platform:
- Handle
- Profile URL
- Follower/subscriber count
- Average views
- Average likes (optional)
- Average comments (optional)
- Engagement rate (calculated only when enough valid data exists)
- Audience country percentages, including UAE percentage
- Last updated date
- Data source: official API / creator submitted / admin verified

If official OAuth/API access is unavailable:
- Allow manual entry.
- Require screenshot evidence for metrics marked as verified.
- Label unverified values “Creator provided”.
- Do not fabricate verification.

### Screen C5 — Portfolio
- Upload 3–10 examples.
- Each asset has platform, format, caption/description and optional public post URL.
- User confirms they own or have permission to share the content.
- Images/videos should be compressed and stored securely.
- Allow reordering and deletion.

### Screen C6 — Packages and rates
Creators can add service packages:
- Package title
- Platform
- Deliverable type (Reel, TikTok, Story set, YouTube integration, UGC video, photo set, etc.)
- Quantity
- Maximum video duration
- Posting requirement (posted on creator channel / delivered as UGC only)
- Price in AED
- Estimated delivery days
- Included revisions
- Usage rights / licensing options (clear and configurable)
- Optional add-ons

Allow “Starting from” pricing, but show exact package prices when a package is selected.

### Screen C7 — Compliance / permit information
- Ask whether creator has the required UAE advertiser permit / licence for the activity.
- Permit number.
- Issuing authority (if applicable).
- Expiry date.
- Upload supporting document.
- Status: not submitted / pending / verified / rejected / expired / needs information.

The platform must not present a creator as “Permit verified” until an authorised admin or approved verification integration has verified it. Do not give legal advice. Make the requirement configurable based on current written UAE legal advice.

### Screen C8 — Payout onboarding
- Explain payout eligibility and verification.
- Connect a provider-hosted onboarding flow when supported.
- Do not collect full bank card details directly.
- Store provider account reference and status, not secret credentials.
- If provider onboarding is unavailable, mark payout setup “Not available yet” and explain that payouts cannot be activated until setup is complete.

### Screen C9 — Profile preview
Show how businesses will see the creator.
Allow edits.
CTA: “Submit profile for review”.

Creator status:
- `draft`
- `pending_review`
- `active`
- `needs_changes`
- `restricted`
- `suspended`

---

# 7. BUSINESS APP — SCREEN-BY-SCREEN SPECIFICATION

## 7.1 Discover screen

Purpose: Find suitable creators quickly.

Header:
- Greeting / business name.
- Search field: “Search creators, niches or locations”.
- Notification icon.
- Optional profile avatar.

Promotional banner:
- “Free for your first 100 businesses.”
- “No commission on eligible first deals.” (Only show if the current account is eligible and promotion rules are configured.)
- Never imply unlimited free usage if the promotion has limits or expiry.

Category chips:
- Food
- Beauty
- Fitness
- Fashion
- Lifestyle
- Hospitality
- Events
- UGC

Creator list:
- Paginated / infinite scroll.
- Creator cards as defined in design system.
- CTA “View profile”.

Filters (bottom sheet or full filter page):
- Category
- Platform
- Location / emirate / city
- Followers range
- Average views range
- Engagement range
- UAE audience share
- Price range (AED)
- Deliverable type
- Verified permit only
- Available for work
- Sort by recommended, price low-high, price high-low, followers, engagement

Search behavior:
- Debounced query.
- Server-side filtering and pagination.
- Preserve selected filters when opening a profile and returning.
- Empty state suggests removing filters.
- Error state has retry.

## 7.2 Creator profile screen

Sections:
1. Hero
   - Profile image
   - Name
   - Verified badge, if verified
   - City
   - Niche
   - Short bio
   - Social profile links
2. Audience snapshot
   - Followers
   - Average views
   - Engagement
   - UAE audience
   - Data source / last updated
3. Portfolio
   - Image/video gallery
   - Open item in viewer
4. Packages
   - Package title and details
   - Price in AED
   - Delivery time
   - Revision count
   - Usage rights summary
   - “Request this package”
5. Compliance
   - Permit status only if approved to display.
6. Reviews
   - Verified completed-deal reviews only.
7. Actions
   - Save creator
   - Send offer
   - Report profile

Do not show private legal name, personal documents, bank information or internal moderation notes.

## 7.3 Offer creation screen

This is a critical screen.

Header:
- “Offer to [Creator]”
- Back navigation.

Show selected creator and package.

Fields:
- Deliverable type
- Quantity
- Platform
- Video length / content specifications
- Posting requirement
- Deadline (date or number of days after funding)
- Revisions included
- Required brand tags / mentions
- Required hashtags
- Required caption wording
- Required disclosure wording (configurable after legal review)
- Prohibited claims / content
- Brand assets / logo upload
- Product/service details
- Location and attendance details if in-person
- Usage rights and duration
- Exclusivity (optional; explicit scope and dates)
- Additional instructions

Price:
- Pre-fill creator package price.
- Business can propose a different amount if negotiation is enabled.
- Show creator asking price for context.
- Validate min/max limits configured by admin.
- No silent price changes.

CTA:
- “Review offer”
- Optional “Save draft”

## 7.4 Offer review screen

Show a complete summary:
- Creator
- Package
- Deliverables
- Deadline
- Revisions
- Usage rights
- Price
- Applicable platform fee
- Total business cost (if business pays fee)
- Estimated creator payout (if creator fee applies)
- Promotion discount / waived commission if eligible
- VAT/tax line only when correctly configured and applicable
- Final total

Buttons:
- “Send offer”
- “Edit offer”

Sending an offer does not charge the business. It creates a pending offer for the creator to accept, decline or counter.

## 7.5 Negotiation screen

Chat-like interface tied to a deal/offer thread.

Must support:
- Text messages
- Offer cards
- Counter-offer cards
- Attachment links
- System status messages
- Read state (optional MVP)
- Timestamps
- Message reporting

Offer card fields:
- Price
- Deliverables
- Deadline
- Revisions
- Usage rights
- Expiry date/time
- Sender
- Status

Actions:
- Accept
- Decline
- Counter-offer

Rules:
- Every counter-offer creates a new immutable offer version.
- Only one active offer version at a time.
- A deal is not considered agreed until both parties have accepted the same final terms.
- If offer expires, mark it expired and allow a new offer.
- Prevent accepting an old version after a newer version exists.
- Record every action in an audit log.

## 7.6 Deals list

Tabs/filters:
- All
- Negotiating
- Awaiting payment
- In progress
- Waiting for review
- Changes requested
- Approved
- Live
- Completed
- Disputed
- Cancelled

Deal card:
- Creator
- Deliverable
- Deal amount
- Current status
- Deadline
- Last update
- Next action

Show a clear next-step label, e.g.:
- “Review counter-offer”
- “Complete payment”
- “Waiting for creator”
- “Review submitted content”
- “Confirm live post”

## 7.7 Deal detail — operational centre

Header:
- Creator/business counterpart
- Deal ID
- Status badge
- Amount

Progress timeline:
1. Offer accepted
2. Payment funded/authorised by provider
3. Creator working
4. Content submitted
5. Business review
6. Platform review (if required)
7. Content approved
8. Post published / live link confirmed
9. Payout processing
10. Completed

Sections:
- Agreed brief
- Deliverables
- Deadline
- Revisions remaining
- Payment breakdown
- Uploaded files
- Messages
- Activity history
- Post link
- Analytics
- Support / dispute

The UI must clearly distinguish:
- Content approved
- Post confirmed live
- Payout initiated
- Payout completed

These are not interchangeable states.

## 7.8 Checkout — MUST BE POLISHED

Checkout is a high-priority conversion screen. It must feel trustworthy, simple and transparent.

### Checkout screen layout

Top:
- Back button.
- Title: “Review and pay”.
- Short reassurance: “Your payment is processed securely by our payment partner.”

Deal summary card:
- Creator avatar and name.
- Deliverable description.
- Quantity.
- Deadline.
- Agreed price.

Price breakdown:
- Creator deal price.
- Business/platform fee (if charged to business).
- Creator fee (if charged to creator, shown as an explanation but not added to business total).
- Discount / first-100 promotion if eligible.
- VAT/tax only if legally applicable and configured.
- Total to pay now.

Example based on supplied prototype:
- Deal price: AED 1,200
- App fee: 8% = AED 96
- Creator receives before any other applicable deductions: AED 1,104
- Business total if fee is charged on top: AED 1,296

Important: The prototype shows a different presentation in which the AED 1,200 is the business price and the app fee is deducted from the creator’s amount. The actual fee payer must be an admin-configurable business rule. Do not mix these models. The example above is illustrative only; implement one explicit fee policy at a time and show the actual result.

### Checkout fee model configuration

Support these policy modes:
- `business_pays_fee`: business pays deal price + platform fee.
- `creator_pays_fee`: business pays deal price; fee is deducted from creator payout.
- `split_fee`: fee is divided according to configured percentages.
- `platform_absorbs_fee`: promotional waiver or free tier.

Settings:
- Commission rate default for prototype testing: 8%.
- Allowed production range in business plan: 5–10%, configurable.
- Promotion: first 100 businesses and first 100 creators can be eligible separately, with expiry and usage counters. A business plan suggests a time limit (e.g. three months); configure the exact campaign terms rather than hardcoding.
- Fee calculation must use integer minor units / decimal-safe arithmetic. AED has two decimal places.
- Round consistently and document the rounding rule.

### Checkout content

Include:
- Payment method selection from provider-supported methods.
- Card / Apple Pay / Google Pay only when provider and device support them.
- Billing details if provider requires them.
- Checkbox confirming agreement to the deal terms.
- Link to Terms, Refund Policy and Privacy Policy.
- “Pay AED X” button.
- Security note.
- Clear explanation of the payment and release process.

### Payment sequence

1. Business taps Pay.
2. Client calls backend to create a checkout/payment session.
3. Backend revalidates deal state, agreed price, fees, promotion eligibility, tax configuration and payer permissions.
4. Backend creates provider payment intent/session using idempotency key.
5. Client opens provider-hosted checkout/payment UI.
6. Provider returns the user to app.
7. App displays “Confirming payment” until backend receives/verifies provider event or retrieves authoritative status.
8. Backend processes verified webhook.
9. Deal changes to `payment_funded` or the provider-specific equivalent only after authoritative confirmation.
10. Creator receives notification that work can begin.

Never mark payment successful solely because the user returned from the payment page.

### Checkout states
- Loading quote
- Ready to pay
- Payment processing
- Payment succeeded / awaiting deal activation
- Payment requires action
- Payment failed
- Payment cancelled
- Payment timed out
- Payment already completed
- Deal no longer payable
- Provider unavailable

### Error messages
Use calm, specific language:
- “Your payment could not be completed. No new payment has been confirmed. Please try another method.”
- “This offer has expired. Return to the conversation to review the latest offer.”
- “We’re still confirming your payment. You can safely leave this screen; we’ll update your deal when confirmation arrives.”
- “Payment is temporarily unavailable. Your deal has not been marked as paid.”

### Refunds and cancellations
- Never promise an instant refund.
- Display provider status and expected timing only when supplied by provider.
- Refunds must be created through backend/provider API.
- Record reason, amount, actor and provider reference.
- Partial refunds require explicit permission and audit logging.
- Do not delete the original payment record.

### Critical legal/payment note
Do not describe the product as holding money in its own bank account. Funds must be handled by a properly approved payment provider and structure. The business plan explicitly identifies holding and transferring customer funds as a UAE legal risk. The platform must obtain written UAE legal advice and provider approval before enabling live payments or marketing “escrow” protection.

---

# 8. CREATOR APP — SCREEN-BY-SCREEN SPECIFICATION

## 8.1 Opportunities screen
- List open business briefs.
- Search and filter by category, platform, city, budget, deadline and deliverable.
- Campaign cards show business, goal, compensation, deliverables, location and application deadline.
- Show whether offer is paid, product/service exchange or mixed compensation.
- Do not show campaigns the creator is ineligible to apply for.

## 8.2 Campaign brief detail
- Business profile and verification status.
- Campaign description.
- Required content.
- Deliverables and quantities.
- Deadline.
- Budget / compensation.
- Usage rights.
- Location requirements.
- Eligibility and compliance notes.
- Apply button.

## 8.3 Apply to campaign
- Short pitch.
- Proposed package.
- Proposed price if allowed.
- Availability.
- Relevant portfolio items.
- Confirm application.
- Application status visible after submission.

## 8.4 Creator offers
- Incoming offers list.
- Each offer shows business, deliverable, price, deadline, revisions, expected payout and expiry.
- Accept / decline / counter.
- Explain net payout before acceptance.

## 8.5 Creator deal detail
Same shared deal data as business, but creator-specific next actions:
- Accept terms.
- Confirm payment funded before starting.
- Upload draft/final content.
- Submit post URL.
- Add screenshot evidence.
- Respond to requested changes.
- View payout status.
- Open dispute.

## 8.6 Upload content
Support:
- Video upload.
- Image upload.
- Caption text.
- Social platform.
- Version number.
- Optional creator note.
- File size/type validation.
- Upload progress and retry.
- Private storage with signed access.
- File scanning where available.

Submission must create an immutable content version. A revision must not overwrite the original submission.

## 8.7 Creator earnings
Summary:
- Available balance / payout-ready amount only if provider supports this concept.
- Pending amount.
- Paid amount.
- Recent transactions.

Transaction rows:
- Deal
- Gross deal value
- Platform fee
- Other deductions (if applicable)
- Net payout
- Status
- Date
- Provider reference (masked)

Do not represent internal ledger values as spendable money if the provider does not expose a wallet/balance.

## 8.8 Creator stats
- Completed deals.
- Total views submitted/verified.
- Average views.
- Likes/comments/saves where supplied.
- Promo-code uses.
- Link clicks.
- Earnings.
- Date range selector.

Every metric must show provenance:
- Platform API
- Creator-submitted screenshot
- Manual admin verification

---

# 9. CONTENT REVIEW AND APPROVAL WORKFLOW

## 9.1 Review screen

Header:
- “Review content”
- Creator name, deliverable and version.
- Video/image player.
- Download only if permissions allow.
- Brief checklist.

Checklist examples from prototype:
- Brand logo shown within first 5 seconds.
- Video length within agreed limit.
- Business tagged in caption.
- Required hashtags included.
- Required disclosure included, according to approved legal guidance.
- Required offer code included in caption if applicable.
- Prohibited wording absent.
- Correct deliverable format.
- Correct usage rights / posting destination.

Checklist must be generated from the actual deal brief, not hardcoded for every deal.

## 9.2 Review outcomes
Business can:
- Approve content.
- Request changes.
- Open dispute.

Platform admin can:
- Approve platform compliance review.
- Reject / flag.
- Request clarification.
- Escalate.

## 9.3 Request changes
Require:
- One or more checklist items.
- Written explanation.
- Optional timestamp in video.
- Revision count display.

Rules:
- Only allow the number of revisions agreed in deal.
- If revisions exhausted, direct users to negotiation/support/dispute flow.
- Revision requests do not automatically trigger refund.
- Keep previous content versions and review history.

## 9.4 Approval and posting
Approval of a draft is not proof that a post is live.

If deal requires posting:
1. Business approves content.
2. Creator publishes to agreed platform.
3. Creator submits public post URL.
4. Creator uploads evidence if automatic verification is unavailable.
5. Business confirms link is correct, or flags a problem.
6. Admin/provider workflow confirms release conditions.
7. Payout is initiated only under the agreed, legally approved payment flow.

For UGC-only deliverables, the deal may be completed on approved asset delivery without a public post. This must be a separate deliverable mode in the deal.

## 9.5 Timeouts and automatic decisions
The business plan suggests a defined response window and possible automatic approval if the business does not respond. Do not choose a legally binding timeout without product/legal approval.

Implement configurable settings:
- Review window in hours/days.
- Reminder schedule.
- Whether auto-approval is enabled.
- Whether a manual admin review is required.
- Dispute freeze rules.

Default MVP behavior: remind the business and escalate overdue reviews to the admin queue. Do not auto-release money until the payment provider and legal terms explicitly support that rule.

---

# 10. PAYMENTS, LEDGER AND FINANCIAL INTEGRITY

## 10.1 Architecture
Create a provider abstraction:
- `PaymentProvider`
- `createCheckoutSession`
- `getPaymentStatus`
- `verifyWebhook`
- `createRefund`
- `createTransferOrPayout`
- `getConnectedAccountStatus`
- `createConnectedAccountOnboardingLink`

Implement a sandbox/mock adapter for development, clearly named `MockPaymentProvider`. It must never be enabled in production.

Implement a real provider adapter only after current UAE availability, business eligibility, creator payout eligibility and provider terms are confirmed.

## 10.2 Stripe Connect caveat
Stripe's published UAE Connect guidance indicates limitations for UAE platforms and connected accounts. In particular, UAE connected account holders require an eligible UAE business structure and valid UAE trade licence; individuals without a licence are not currently supported for connected accounts under the cited guidance. Some charge types are restricted for UAE platforms.

Therefore:
- Do not assume all creators can be paid through Stripe Connect.
- Do not assume a marketplace escrow arrangement is permitted.
- Keep provider selection abstract.
- Add a creator payout eligibility state.
- Do not enable live payment until provider confirms this exact marketplace use case in writing.
- Investigate an alternative licensed UAE payment/payout provider with marketplace support.
- Do not store or transfer customer funds yourself.

## 10.3 Financial data model
Use an immutable transaction ledger:
- Payment
- Payment attempt
- Provider event
- Fee calculation
- Refund
- Transfer / payout
- Adjustment (admin-only, reason required)

Do not mutate a payment amount after payment confirmation. Corrections use separate adjustment/refund records.

Every record:
- Currency
- Amount in minor units
- Status
- Provider reference
- Created timestamp
- Updated timestamp
- Related deal
- Actor / source
- Idempotency key where relevant

## 10.4 Idempotency and webhook safety
- Verify provider webhook signature.
- Store provider event ID with unique constraint.
- Reject duplicate event processing.
- Process event in a database transaction.
- Reconcile asynchronous statuses.
- Log failed event processing and allow safe retry.
- Never trust client redirect query parameters as payment confirmation.

## 10.5 Payment statuses
- `not_started`
- `checkout_created`
- `requires_action`
- `processing`
- `succeeded`
- `failed`
- `cancelled`
- `partially_refunded`
- `refunded`
- `disputed`
- `payout_pending`
- `payout_processing`
- `payout_paid`
- `payout_failed`
- `on_hold`

Provider-specific statuses must map to these internal states without losing the original provider status.

---

# 11. DEAL STATE MACHINE

Implement a strict backend state machine. All transitions must be validated server-side.

Suggested states:
1. `draft`
2. `offer_sent`
3. `counter_offered`
4. `accepted_pending_payment`
5. `payment_pending`
6. `payment_funded`
7. `in_progress`
8. `content_submitted`
9. `business_review`
10. `changes_requested`
11. `content_approved`
12. `awaiting_live_post`
13. `live_post_submitted`
14. `live_post_confirmed`
15. `payout_pending`
16. `payout_processing`
17. `completed`
18. `disputed`
19. `cancelled`
20. `expired`
21. `refunded`
22. `on_hold`

Examples:
- `offer_sent` → `counter_offered`
- `offer_sent` → `accepted_pending_payment`
- `accepted_pending_payment` → `payment_pending`
- `payment_pending` → `payment_funded` only after verified provider confirmation
- `payment_funded` → `in_progress`
- `in_progress` → `content_submitted`
- `content_submitted` → `business_review`
- `business_review` → `changes_requested`
- `changes_requested` → `content_submitted`
- `business_review` → `content_approved`
- `content_approved` → `awaiting_live_post` for posted deliverables
- `content_approved` → `payout_pending` for UGC-only deliverables if terms permit
- `awaiting_live_post` → `live_post_submitted`
- `live_post_submitted` → `live_post_confirmed`
- `live_post_confirmed` → `payout_pending`
- `payout_pending` → `payout_processing`
- `payout_processing` → `completed` after provider confirmation

Any dispute transition:
- Freeze further automated release actions.
- Create dispute record.
- Notify both parties.
- Add admin queue item.
- Preserve all files, messages and payment references.

Do not allow arbitrary status updates from the client.

---

# 12. MESSAGING, NOTIFICATIONS AND SUPPORT

## 12.1 In-app messaging
- Conversation linked to offer/deal.
- Text messages.
- Attachments.
- System events.
- Unread count.
- Block/report functionality.
- Server-side access control.

Keep communication inside the app during active deals. The business plan identifies off-platform payment as a leakage risk. Do not expose private phone/email before the appropriate point in the flow.

## 12.2 Push and in-app notifications
Events:
- New offer
- Counter-offer
- Offer accepted
- Offer declined
- Payment confirmed
- Creator started work
- Content submitted
- Revision requested
- Content approved
- Post link submitted
- Payout initiated
- Payout completed
- Deadline reminder
- Dispute opened
- Support reply

Preferences:
- Push on/off by category.
- Email notifications.
- Marketing notifications separate and opt-in.

Use Expo push notifications or another provider behind an abstraction. Store notification delivery state.

## 12.3 Help centre
Prototype includes “Help, any hour” and multilingual chat.

MVP:
- Searchable help articles.
- FAQ categories: account, creator profiles, offers, payments, content, payouts, disputes.
- Contact support ticket.
- Deal-linked support request.
- Status and reply history.

AI help bot can be a later phase. If introduced:
- It may answer basic “how the app works” questions from approved help content.
- Payment, dispute, legal and regulatory questions must be handed to a human.
- Never let AI promise refunds, payouts or legal outcomes.
- Make it clear when the user is talking to AI.

---

# 13. STATS AND REPORTING

## 13.1 Deal-level stats
Display:
- Views
- Likes
- Comments
- Saves
- Views by day
- Promo code uses
- Link clicks
- Deal value
- Platform fee
- Creator payout
- Posting date
- Data source
- Last updated time

The supplied prototype example shows:
- 12,480 views
- 1,036 likes
- 87 comments
- 214 saves
- 18 promo-code uses
- 342 link clicks
- AED 1,200 deal price
- AED 96 app fee (8%)
- AED 1,104 creator payout

Treat these as sample prototype figures only. Do not seed them as real customer results.

## 13.2 Data sources
Version one:
- Creator submits public post link.
- Creator uploads screenshot evidence.
- Business can confirm or flag.
- Admin can mark as manually verified.
- Store source and timestamp.

Later:
- Official platform APIs, subject to permissions and platform rules.
- Automated metrics refresh.
- Promo codes.
- Tracking links.
- QR codes.
- Sales reporting.

Never scrape private data or claim live metrics without an authorised data source.

## 13.3 Business dashboard
Desktop dashboard should include:
- Active deals
- Waiting for review
- Funds/payment status (use accurate provider terminology)
- Views this month
- Deals table
- Needs your attention
- Views by creator
- Recent activity
- Quick action “Find creators”

Use charts only where they answer a question. Include empty states and date filters.

---

# 14. ADMIN CONSOLE

Build a secure responsive web admin application.

## 14.1 Overview
Cards:
- New users
- Pending creator reviews
- Pending permit reviews
- Active deals
- Content awaiting review
- Open disputes
- Payments requiring attention
- Completed deals
- Gross deal value
- Platform revenue

## 14.2 User management
Search by:
- Name
- Email
- User ID
- Business name
- Creator handle
- Status

Actions:
- View profile
- Approve/reject
- Request changes
- Restrict/suspend
- Restore account
- Add internal note

All actions require permission and audit record.

## 14.3 Verification queue
Show submitted fields and documents.
Admin decision:
- Approve
- Reject with reason
- Request additional information
- Mark expired

Sensitive documents must use private storage and role-checked access.

## 14.4 Content review queue
Filters:
- Submitted date
- Deal
- Creator
- Business
- Status
- Flagged checklist item

Admin can inspect content and review history.

## 14.5 Payment operations
Show:
- Deal ID
- Payment ID
- Provider
- Amount
- Fee
- Currency
- Provider status
- Internal status
- Webhook status
- Refund status
- Payout status

No “release funds” button unless the provider supports the action and the admin has explicit permission. Any manual financial action requires reason, confirmation and audit log.

## 14.6 Disputes
Dispute record:
- Initiated by
- Reason category
- Description
- Related deal
- Evidence/files
- Messages
- Payment state
- Admin owner
- Resolution
- Refund/payout decision reference

Possible outcomes:
- Creator completes work
- Business accepts content
- Revision agreed
- Partial refund (only if provider and policy support)
- Full refund
- Payout to creator
- Further legal/support escalation

Do not let an AI model decide financial disputes.

---

# 15. DATABASE DESIGN

Use PostgreSQL with migrations. Suggested tables:

## Identity and profiles
- `users`
  - id (UUID)
  - email
  - phone
  - auth_provider_id
  - role
  - status
  - email_verified_at
  - phone_verified_at
  - created_at
  - updated_at

- `business_profiles`
  - id
  - owner_user_id
  - business_name
  - business_type
  - category_id
  - description
  - website_url
  - logo_path
  - country_code
  - emirate
  - city
  - area
  - verification_status
  - created_at
  - updated_at

- `creator_profiles`
  - id
  - user_id
  - display_name
  - bio
  - avatar_path
  - country_code
  - emirate
  - city
  - languages (JSON/array)
  - profile_status
  - permit_status
  - created_at
  - updated_at

- `categories`
- `creator_category_links`
- `social_accounts`
- `social_metrics_snapshots`
- `creator_portfolio_items`
- `creator_packages`
- `package_addons`
- `permit_submissions`
- `verification_documents`

## Campaigns and applications
- `campaigns`
- `campaign_deliverables`
- `campaign_applications`
- `saved_creators`

## Offers and deals
- `conversations`
- `messages`
- `offers`
- `offer_versions`
- `deals`
- `deal_deliverables`
- `deal_requirements`
- `deal_activity_events`
- `deal_content_submissions`
- `deal_content_files`
- `deal_reviews`
- `deal_post_links`
- `deal_metrics_snapshots`
- `deal_ratings`

## Payments
- `payment_customers`
- `connected_accounts`
- `payments`
- `payment_attempts`
- `provider_events`
- `fee_calculations`
- `refunds`
- `payouts`
- `ledger_entries`
- `promotion_campaigns`
- `promotion_redemptions`

## Support and admin
- `support_tickets`
- `support_messages`
- `disputes`
- `dispute_evidence`
- `admin_notes`
- `audit_logs`
- `notifications`
- `notification_preferences`
- `feature_flags`
- `platform_settings`

Database requirements:
- UUID primary keys.
- Foreign keys and appropriate delete rules.
- Unique constraints for email/provider IDs/event IDs.
- Indexes for common filters and joins.
- Created/updated timestamps.
- Soft delete only where appropriate; financial records must not be deleted.
- Row-level security or equivalent server-side authorisation.
- Never expose private document storage paths publicly.
- Avoid storing duplicated calculated totals unless snapshotting is necessary for immutable deal terms.

---

# 16. API / SERVER ACTIONS

Design typed service endpoints. Exact routing can follow the selected framework.

Auth:
- Register
- Verify email
- Verify phone
- Login
- Logout
- Refresh session
- Reset password
- Delete account request

Profiles:
- Get/update own profile
- Upload avatar
- Upload portfolio
- Submit profile for review
- Admin approve/reject
- Search creators
- Get creator public profile
- Save/unsave creator

Packages:
- Create/update/archive package
- List creator packages
- Get package details

Campaigns:
- Create/update/publish campaign
- Search campaigns
- Apply
- Withdraw application
- Accept/reject application

Offers:
- Create offer
- Send offer
- Counter offer
- Accept offer
- Decline offer
- Expire offer
- Get offer history

Deals:
- Create deal from accepted final offer
- Get deal
- List deals by role
- Get activity
- Update allowed deal action
- Cancel if policy allows
- Open dispute

Payments:
- Create checkout quote
- Create provider checkout session
- Get authoritative payment status
- Provider webhook endpoint
- Create refund
- Start payout
- Get payout status
- Reconcile payment

Content:
- Create upload URL
- Complete upload
- Submit content version
- Request revision
- Approve content
- Submit post URL
- Confirm post
- Add stats evidence

Messaging:
- List conversations
- Get messages
- Send message
- Upload attachment
- Mark read

Support:
- Create ticket
- Reply
- Assign ticket
- Close ticket

Admin:
- Review queue
- Verify creator
- Review permit
- Review content
- Manage disputes
- Manage fee configuration
- Manage promotion
- View audit logs

Every endpoint must:
- Validate input schema.
- Authenticate the user.
- Authorise role and record access.
- Rate-limit sensitive actions.
- Return typed errors.
- Avoid leaking internal details.
- Log important state changes.

---

# 17. SECURITY, PRIVACY AND COMPLIANCE

Security requirements:
- Secure authentication and session handling.
- MFA for admin accounts.
- Server-side authorisation on every sensitive operation.
- Row-level data access policies.
- Signed upload/download URLs.
- File type and size validation.
- Malware scanning where available.
- Rate limiting.
- Abuse/report controls.
- Brute-force protection.
- Audit trail for financial/admin events.
- Encryption in transit and at rest through managed infrastructure.
- Secret management.
- Backups and recovery testing.
- No card details stored by the app.
- No public exposure of permit, identity or bank documents.

Privacy:
- Collect only information needed for the product.
- Explain why creator metrics and permit details are collected.
- Separate public profile information from private compliance information.
- Provide account deletion request workflow.
- Define retention and deletion rules with legal counsel.
- Allow marketing consent to be withdrawn.
- Do not sell user data or expose private user contact details.

UAE launch checklist requiring qualified advice:
- Company and relevant trade licence.
- Marketplace/payment model legal review.
- Written advice on custody/holding/movement of funds.
- Payment provider written approval for exact use case.
- Creator payout eligibility.
- Advertiser permit requirements for creators and any platform/brand obligations.
- Advertising disclosure requirements.
- Terms of Service.
- Privacy Policy.
- Refund/cancellation/dispute policy.
- Content and usage-rights agreement.
- Tax/VAT handling and invoicing.
- Data protection and cross-border data handling.

Do not present legal assumptions as settled law. The business plan flags holding customer funds and influencer permit compliance as major risks. Confirm current rules with UAE counsel and the relevant authority before live launch.

---

# 18. RECOMMENDED TECH STACK

Use this stack unless the existing repository has a strong, working alternative:

## Customer app
- React Native
- Expo
- TypeScript
- Expo Router
- React Hook Form
- Zod validation
- TanStack Query for server state
- Zustand only for small client state
- React Native Reanimated where useful
- A consistent component library/design system

## Admin dashboard
- Next.js
- TypeScript
- App Router
- Tailwind CSS
- Accessible component primitives
- TanStack Table for admin data grids
- Chart library for dashboards

## Backend
Preferred MVP option:
- Supabase Auth
- PostgreSQL
- Supabase Storage (private buckets)
- Supabase Edge Functions or a secure server API for privileged business logic
- Database migrations
- Row-level security

Alternative:
- NestJS/Node backend + PostgreSQL + object storage, if repository or scale requirements justify it.

Important:
- Payment calculations, webhooks, deal state machine and admin actions must live in trusted server-side code, not in a mobile client.
- Never expose Supabase service-role keys to clients.
- Use generated database types where possible.

## Quality
- ESLint
- Prettier
- TypeScript strict mode
- Unit tests
- Integration tests
- End-to-end tests for critical flows
- CI workflow for lint/typecheck/test/build

---

# 19. FOLDER STRUCTURE

Suggested monorepo:

```text
/
  apps/
    mobile/
      app/
      src/
        components/
        features/
          auth/
          onboarding/
          discover/
          creators/
          campaigns/
          offers/
          deals/
          checkout/
          content-review/
          earnings/
          stats/
          support/
          profile/
        hooks/
        lib/
        navigation/
        theme/
        types/
    admin/
      app/
      src/
        components/
        features/
          overview/
          users/
          verification/
          deals/
          content-review/
          payments/
          disputes/
          support/
          settings/
        lib/
        types/
  packages/
    shared/
      src/
        schemas/
        types/
        constants/
        money/
        deal-state-machine/
        permissions/
    ui/
      src/
  supabase/
    migrations/
    functions/
    seed.sql
  docs/
  .env.example
  README.md
  CLAUDE.md
```

Adapt if a monorepo would add unnecessary complexity to an existing repository.

---

# 20. DEMO DATA AND SEEDING

Create realistic, clearly marked demo records:
- Business: “Palm & Bean Café” (sample)
- Creator: “Layla K.” (sample)
- Creator: “Omar S.” (sample)
- Creator: “Nadia R.” (sample)
- Creator: “Sara M.” (sample)

Use sample values inspired by the supplied prototype only for local demo:
- Layla: Food and dining, Dubai, 48K followers, 12.4K average views, 4.8% engagement, 82% UAE audience, AED 1,200 per video.
- Omar: Fitness, Dubai, 31K followers, 8.1K average views, 5.6% engagement, 76% UAE audience, AED 900 per video.

Every demo profile must carry `is_demo = true` or equivalent. Never display demo metrics as verified real-world creator data.

Seed deal examples:
- Negotiating
- Awaiting payment
- In progress
- Waiting for review
- Live / completed
- Disputed

Create a demo admin account through documented local seed instructions only. Never ship default admin credentials to production.

---

# 21. SCREEN INVENTORY AND ACCEPTANCE CRITERIA

## Authentication
- Welcome
- Register
- Login
- OTP verification
- Forgot password
- Reset password
- Terms and privacy links

Acceptance:
- Invalid inputs show inline errors.
- Session persists securely.
- Logout works.
- Unverified users cannot perform restricted actions.

## Business
- Business onboarding
- Discover
- Search/filter
- Creator profile
- Offer builder
- Offer review
- Negotiation
- Checkout
- Deals list
- Deal detail
- Content review
- Stats
- Help
- Profile/settings

Acceptance:
- Search filters work server-side.
- Offer versions are immutable.
- Checkout totals match server quote.
- Payment success is webhook/provider-confirmed.
- Business can review content and request a revision within agreed limit.
- Business can submit a dispute.

## Creator
- Creator onboarding
- Profile editor
- Social metrics
- Portfolio
- Packages
- Permit status
- Opportunities
- Campaign detail
- Apply
- Incoming offers
- Negotiation
- Deal detail
- Upload content
- Submit live post
- Earnings
- Stats
- Help

Acceptance:
- Creator can set rates.
- Creator can see net payout before accepting.
- Creator cannot start paid work before required payment status.
- Creator can upload a new immutable content version.
- Creator can see payout status accurately.

## Admin
- Admin login
- Overview
- Creator/business review
- Permit review
- Deal list
- Content queue
- Payment operations
- Disputes
- Support
- Settings
- Audit log

Acceptance:
- Admin routes are protected.
- Every privileged action is logged.
- Financial actions require explicit permission and confirmation.
- Admin cannot silently edit historic payment amounts.

---

# 22. ERROR, EMPTY AND LOADING STATES

Every data-driven screen must include:
- Initial loading state.
- Skeleton state for list/card content.
- Empty state.
- Error state with retry.
- Offline/connection state where relevant.
- Permission denied state.
- Session expired state.

Examples:
- No creators: “No creators match these filters. Try widening your search.”
- No deals: “Your collaborations will appear here once you send or accept an offer.”
- No stats: “Stats will appear after your creator submits a live post.”
- Upload failed: “Your file could not be uploaded. Check your connection and try again.”
- Payment pending: “We’re confirming your payment. Your deal will update automatically.”
- Permit pending: “Your documents are under review. You’ll be notified when the review is complete.”

Do not use a blank white screen as an error state.

---

# 23. PERFORMANCE AND RELIABILITY

Targets:
- Fast first meaningful screen.
- Paginate creator lists.
- Resize/compress images.
- Lazy-load portfolio media.
- Avoid unnecessary rerenders.
- Cache safe read-only data.
- Invalidate caches after mutations.
- Use background retry only for safe idempotent operations.
- Add monitoring for server errors, failed uploads, payment webhooks and crashes.
- Add database indexes for discovery and deal lists.
- Avoid loading all messages or all deals at once.

---

# 24. ANALYTICS AND PRODUCT EVENTS

Track product events with privacy-conscious IDs:
- `signup_started`
- `signup_completed`
- `onboarding_completed`
- `creator_profile_submitted`
- `creator_profile_approved`
- `creator_search`
- `creator_profile_viewed`
- `creator_saved`
- `offer_created`
- `offer_sent`
- `counter_offer_sent`
- `offer_accepted`
- `checkout_started`
- `payment_confirmed`
- `deal_started`
- `content_submitted`
- `revision_requested`
- `content_approved`
- `post_confirmed`
- `payout_completed`
- `dispute_opened`
- `deal_completed`

Core weekly business metrics:
- Completed paid deals.
- Days from sign-up to first deal.
- Percentage of deals paid through the platform.
- Repeat deals per business.
- Offer acceptance rate.
- Checkout conversion rate.
- Median time to content submission.
- Revision rate.
- Dispute rate.
- Creator payout success rate.
- Revenue after payment processing costs.

Do not send personal messages, bank details, identity documents or private content into analytics tools.

---

# 25. PHASED BUILD PLAN

## Phase 0 — Repository and foundation
- Inspect repository.
- Scaffold app(s).
- Set up design tokens.
- Set up auth and database.
- Create migrations.
- Create shared schemas and types.
- Add lint/typecheck/test scripts.

Exit gate: app runs locally; database connects; auth works.

## Phase 1 — Profiles and discovery
- Business onboarding.
- Creator onboarding.
- Creator packages.
- Portfolio upload.
- Creator discovery and filters.
- Profile review/admin approval.

Exit gate: a business can discover an active demo/approved creator and inspect a complete profile.

## Phase 2 — Offers and negotiation
- Offer creation.
- Offer versions.
- Counter-offers.
- Accept/decline.
- Deal state machine.
- Deal activity timeline.
- Messaging.

Exit gate: two test accounts can agree on a complete deal with immutable terms.

## Phase 3 — Checkout and payment sandbox
- Fee configuration.
- Server quote calculation.
- Payment provider abstraction.
- Sandbox checkout.
- Webhook verification.
- Idempotency.
- Payment states.
- Refund model.
- Admin payment visibility.

Exit gate: sandbox payment can be confirmed through verified test webhook; no client-only payment success.

## Phase 4 — Delivery and approval
- Creator upload.
- Content versioning.
- Business review.
- Revision loop.
- Post URL submission.
- Manual admin review.
- Dispute flow.

Exit gate: one complete deal can progress from payment to approved deliverable and recorded live post.

## Phase 5 — Stats, support and polish
- Deal stats.
- Creator earnings view.
- Business dashboard.
- Notifications.
- Help centre.
- Accessibility.
- QA and performance.

Exit gate: pilot users can complete a deal without developer assistance.

## Phase 6 — Live launch readiness
- UAE legal review completed.
- Provider has approved exact marketplace flow.
- Creator payout eligibility resolved.
- Permit requirements confirmed.
- Terms/privacy/refund policies reviewed.
- Security review.
- Production monitoring.
- App Store / Play Store assets and compliance.
- TestFlight / internal testing.
- Release checklist.

Do not activate real-money transactions until every applicable gate passes.

---

# 26. OUT OF SCOPE FOR THE FIRST MVP

Do not build these before the core deal flow is reliable:
- AI video compliance checks.
- Automatic follower authenticity detection.
- Automatic social analytics integrations.
- WhatsApp deal approvals.
- Full Arabic UI.
- QR-code sales attribution.
- Advanced affiliate tracking.
- Multi-creator campaign bulk workflows.
- Performance bonuses.
- Cash + product combined payment logic.
- Subscription plans.
- Complex agency/team management.
- Automated legal/permit interpretation.

Prepare architecture for these features, but do not let them delay the core marketplace.

---

# 27. REQUIRED TEST SCENARIOS

At minimum, write tests for:

### Offers
- Business sends offer.
- Creator accepts current version.
- Creator counters; old version cannot be accepted.
- Expired offer cannot be accepted.
- User cannot accept own offer.

### Pricing
- Correct fee calculation for each fee mode.
- Promotion eligibility counted per side.
- Promotion expiry works.
- Currency rounding is consistent.
- Client cannot tamper with total.
- Tax line is absent unless configured.

### Payments
- Duplicate checkout request is idempotent.
- Failed payment does not fund deal.
- Client redirect alone does not confirm payment.
- Valid webhook confirms payment.
- Invalid webhook signature is rejected.
- Duplicate webhook is processed once.
- Refund updates ledger without deleting payment.
- Payout failure is visible and retryable through authorised process.

### Content
- Creator cannot submit before deal is funded (where required).
- Upload file type/size validation works.
- New submission creates a new version.
- Revision count is enforced.
- Business cannot approve content from another deal.
- Public-post requirement differs from UGC-only requirement.

### Permissions
- Business cannot see another business's private deals.
- Creator cannot see another creator's private documents.
- Support cannot perform financial admin actions.
- Non-admin cannot access admin routes.
- Suspended user cannot create new offers.

### Disputes
- Dispute freezes automated payout.
- Both parties receive notification.
- Admin resolution is logged.
- No automated AI resolution.

---

# 28. APP STORE QUALITY BAR

Before calling the product complete:
- No dead buttons.
- No placeholder lorem ipsum.
- No inconsistent typography or spacing.
- No fake success states.
- No unexplained fee.
- No hidden checkout total.
- No broken back navigation.
- No lost form input when returning from a screen.
- No public private files.
- No unhandled API errors.
- No critical accessibility issue.
- No unverified “verified” badge.
- No false claim that funds are protected/held unless the actual provider and legal structure support it.
- No production secrets in client bundles.
- No admin route accessible to normal users.
- No real payments in demo mode.
- No use of sample creator stats as real marketplace data.

The finished product should feel like a focused, well-funded UAE marketplace: simple, fast, clear, trustworthy and visually consistent.

---

# 29. FINAL INSTRUCTION TO CLAUDE CODE

Build the product described above in the repository.

Prioritise a complete working end-to-end MVP over a large number of superficial screens.

The first complete demonstration must allow:
1. A business to register and complete its profile.
2. A creator to register and complete a profile with packages.
3. Admin to approve the creator profile.
4. Business to discover the creator.
5. Business to send an offer.
6. Creator to counter or accept.
7. Both sides to agree on the same immutable deal terms.
8. Business to complete a sandbox checkout.
9. Backend to confirm payment through a verified sandbox webhook.
10. Creator to upload content.
11. Business to approve or request changes.
12. Creator to submit the live post URL (or complete UGC-only delivery).
13. Admin to review the final state.
14. Payout workflow to be simulated only in sandbox until a real provider is approved.
15. Both sides to see the deal history and accurate status.

Use polished, production-minded UI throughout. Make the mobile app feel native. Make the admin dashboard feel like a real SaaS operations tool. Use original components and design decisions rather than copying competitor screens.

If something cannot be completed because credentials or external approval are missing, finish the integration boundary, create a clear setup guide and label the feature accurately as pending configuration. Never fake a live integration.

**Start by inspecting the repository, then implement Phase 0 and continue through the phases in order.**
