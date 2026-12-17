/**
 * The legal documents people must accept: at sign-up (terms, privacy notice, and the rules for their
 * role) and when paying (payment terms). The text is a DRAFT for a UAE lawyer to review. Company
 * details come from platform settings, and the apps show a "draft" notice until the owner sets
 * `legal.reviewedByLawyer`. Bump TERMS_VERSION when any text changes, so acceptances stay traceable.
 */

export const TERMS_VERSION = '2026-12-17';

export type LegalDocKind = 'terms' | 'privacy' | 'creator_rules' | 'business_rules' | 'payment_terms';

export interface LegalSection {
  heading: string;
  body: string[];
}

export interface LegalDocument {
  kind: LegalDocKind;
  title: string;
  /** One sentence shown above the full text. */
  summary: string;
  sections: LegalSection[];
}

export interface LegalDocumentValues {
  company?: string | null;
  address?: string | null;
  law?: string | null;
  courts?: string | null;
}

const TBC = '[to be completed by the company]';

export const LEGAL_DOCUMENTS: Record<LegalDocKind, LegalDocument> = {
  terms: {
    kind: 'terms',
    title: 'Terms of Service',
    summary: 'The rules for using the marketplace. By creating an account you agree to them.',
    sections: [
      {
        heading: '1. Who we are and what we do',
        body: [
          'The marketplace is operated by {{company}}, {{address}} ("we", "us"). It helps businesses find content creators, agree the terms of a collaboration in writing, and settle payment through our payment partner.',
          'We are a marketplace. The agreement for a collaboration is between the business and the creator. We are not the employer, agent or partner of either side, and we are not a bank. Money is handled by our payment partner, not by us.',
        ],
      },
      {
        heading: '2. Your account',
        body: [
          'You must be at least 18 years old and able to enter a binding contract. Businesses must hold a valid UAE trade licence. Creators must be able to receive payments in their own name.',
          'Everything you give us must be true, complete and current: your name, your mobile number, your email address, your trade licence or identity document, and your profile photo. You must keep it up to date. Giving false or someone else\'s details is grounds for immediate closure.',
          'You must verify your email address and your mobile number. We may ask you to verify your business or your identity before you can send offers, get paid or pay. We may refuse, suspend or close an account when verification fails or cannot be completed.',
          'One person, one account. You are responsible for everything done through your account and for keeping your password and codes private. Tell us at once if you think someone else has used it.',
        ],
      },
      {
        heading: '3. Verification',
        body: [
          'Businesses upload their trade licence and name the authorised signatory. Creators provide their legal name, date of birth and proof of identity (UAE PASS, Emirates ID or passport) and a clear profile photo of themselves.',
          'Our team reviews these documents. Until a check is complete, some features stay closed. We may repeat checks at any time, for example when a licence expires.',
          'We keep identity documents only as long as needed for verification, legal duties and dispute handling, as described in the Privacy Notice.',
        ],
      },
      {
        heading: '4. Rules of conduct',
        body: [
          'You will not: use the marketplace for anything unlawful; mislead anyone; impersonate another person or business; buy or sell followers, views or engagement; post or request content that is hateful, sexually explicit, violent or that promotes products the law restricts; harass other users; or try to break, probe or overload our systems.',
          'You will not take a collaboration that started on the marketplace off the marketplace to avoid fees or protections. If you do, we may suspend your account and keep any amounts owed to us.',
          'You will not share another person\'s personal data, such as phone numbers or ID documents, except as the marketplace asks you to.',
        ],
      },
      {
        heading: '5. Deals, content and payment',
        body: [
          'Offers, counter-offers and accepted terms are recorded in the app. Only the terms recorded in the app count. The rules in the Creator Rules, the Business Rules and the Payment Terms form part of these Terms.',
          'Fees are shown before you pay. The total you see is the total you pay.',
        ],
      },
      {
        heading: '6. Advertising law',
        body: [
          'Sponsored content must follow UAE advertising and media rules, including any permit the creator needs and clear marking of paid content. The Creator Rules explain what we require on the marketplace. Following the law is your responsibility. Our checks do not replace legal advice.',
        ],
      },
      {
        heading: '7. Suspension and closure',
        body: [
          'We may suspend or close an account, remove content, or hold a payout where we reasonably believe these Terms were broken, the law requires it, or there is a risk to other users. We will tell you why unless the law stops us. You may close your account at any time. Deals that are already in progress must be completed or cancelled according to the Payment Terms.',
        ],
      },
      {
        heading: '8. Disputes between users',
        body: [
          'If you and the other party disagree about a deal, use the dispute option in the deal. Our team reviews what was agreed and delivered and decides how the payment is released or refunded under the Payment Terms. Automated tools never decide a dispute or a payment.',
        ],
      },
      {
        heading: '9. Our responsibility',
        body: [
          'We do our best to keep the marketplace available and accurate, but we do not promise it will be free of errors or interruptions. We do not guarantee any result from a collaboration, such as sales or follower growth. To the extent the law allows, we are not responsible for loss caused by the other user, by third-party services, or by events outside our control. Nothing in these Terms limits liability that the law does not allow us to limit.',
        ],
      },
      {
        heading: '10. Changes, law and courts',
        body: [
          'We may update these Terms. We will tell you in the app, and you must accept a new version to keep using the marketplace. Each version and the time you accepted it are recorded.',
          'These Terms are governed by {{law}}. Disputes with us are for {{courts}}.',
        ],
      },
    ],
  },

  privacy: {
    kind: 'privacy',
    title: 'Privacy Notice',
    summary: 'What personal data we collect, why, and your choices.',
    sections: [
      {
        heading: '1. What we collect',
        body: [
          'Account data: name, email address, mobile number, password (stored only as a hash), and the versions of the documents you accepted.',
          'Verification data: for businesses, the trade licence, its details and the signatory; for creators, legal name, date of birth, identity document or UAE PASS confirmation, and profile photo.',
          'Marketplace data: profile, social accounts you link, offers, messages, content you upload, payments and payouts, and support requests.',
          'Technical data: device and sign-in information used to protect your account.',
          'Biometric and identity-check data: if we ask you to check your identity with an automated service, we process an image of your identity document, a live photo or short video of your face, and the result of comparing your face with the document. We collect this only to confirm that you are the person on the document.',
        ],
      },
      {
        heading: '2. Why we use it',
        body: [
          'To run your account and the deals you make, to verify who is on the marketplace, to prevent fraud and abuse, to process payments through our payment partner, to meet legal duties, and to send messages about your account. We send marketing only if you agreed.',
        ],
      },
      {
        heading: '3. Who sees it',
        body: [
          'Other users see your public profile and what is needed for a deal. Identity and licence documents are seen only by our verification staff, and each time one is opened it is logged. Service providers such as our payment partner, email, SMS and WhatsApp senders, our identity and trade licence check services, and hosting handle data for us under contract. We do not sell your data.',
          'Identity and face checks, and trade licence lookups, may run automatically. An automatic check can confirm a match. It never rejects you by itself: anything that does not match is reviewed by a person on our team, and you can ask for that review at any time.',
        ],
      },
      {
        heading: '4. How long we keep it',
        body: [
          'Photos and scans of identity documents are encrypted when stored and are deleted automatically a set number of days after we have decided on the check [period to be set with a lawyer]. We keep only the result of the check (verified or not, and the date). Images taken in the hosted ID check stay with our check provider under its own retention rules, unless the law or a dispute requires us to keep them. Other documents and records are kept as long as the account is open and as long as the law or a dispute requires. You can ask us to delete your account from the app. Some records must be kept for legal reasons.',
        ],
      },
      {
        heading: '5. Your rights',
        body: [
          'You can ask to see, correct, export or delete your data from the app or by writing to us. You can withdraw marketing consent at any time. The company named in the Terms is responsible for your data.',
        ],
      },
    ],
  },

  creator_rules: {
    kind: 'creator_rules',
    title: 'Creator Rules',
    summary: 'The strict rules every creator agrees to before working on the marketplace.',
    sections: [
      {
        heading: '1. Your profile must be real',
        body: [
          'Use a clear photo of yourself as your profile photo. No logos, filters that hide your face, group photos or other people.',
          'Your name, date of birth, identity document and social accounts must be yours and accurate. Follower and view numbers must not be inflated. Fake or bought followers, views or engagement lead to removal.',
        ],
      },
      {
        heading: '2. Permits and licences',
        body: [
          'You are responsible for holding any permit or licence UAE law requires for posting paid content. You must give us the permit details when we ask, and keep them valid.',
        ],
      },
      {
        heading: '3. Delivering work',
        body: [
          'Deliver what the accepted offer says, on time, in the agreed format and number of revisions. Do not change the scope without a new offer in the app.',
          'Only upload content you made or have the right to use. You confirm you have the rights to music, images and anything else in your content.',
          'Every sponsored post must be clearly marked as an advertisement, in the way the offer and our content checks require, for example the #ad tag. Do not delete or hide the marking.',
          'Do not promote products the law restricts or that the business has not approved. Do not make health, money or other claims you cannot support.',
        ],
      },
      {
        heading: '4. Staying on the marketplace',
        body: [
          'Do not ask the business to pay you outside the marketplace for work that began here. Do not share your own contact details to move a deal elsewhere.',
        ],
      },
      {
        heading: '5. Payment and payouts',
        body: [
          'You are paid after the business approves the content, and any live post is confirmed, subject to the release conditions in the Payment Terms. Payouts go only to an account in your own verified name. Until your identity is verified, payouts stay closed.',
          'You are responsible for your own taxes and any registration the law requires of you.',
        ],
      },
      {
        heading: '6. What happens if you break the rules',
        body: [
          'Depending on how serious it is, we may remove content, hold a payout, limit your account, or close it. We may keep a record of why.',
        ],
      },
    ],
  },

  business_rules: {
    kind: 'business_rules',
    title: 'Business Rules',
    summary: 'The strict rules every business agrees to before working on the marketplace.',
    sections: [
      {
        heading: '1. Your business must be real and licensed',
        body: [
          'You confirm that you are authorised to act for the business, that it holds a valid UAE trade licence, and that the licence number, issuing authority, expiry date and signatory you give us are accurate. You must upload a clear copy of the licence and keep it valid. An expired licence closes payments until it is renewed.',
        ],
      },
      {
        heading: '2. Briefs and offers',
        body: [
          'Describe your brief and deliverables honestly and clearly. The accepted offer in the app is the agreement. Do not ask for work outside it without a new offer.',
          'You are responsible for the products, claims and offers you ask creators to promote. You must not ask a creator to promote anything unlawful, restricted, misleading or unsafe, or to hide that content is paid.',
        ],
      },
      {
        heading: '3. Reviewing content',
        body: [
          'Review delivered content within the review window shown in the deal. Approve it, or ask for changes within the number of revisions agreed, with specific reasons. Rejecting content without a reason related to the brief is not allowed.',
        ],
      },
      {
        heading: '4. Paying',
        body: [
          'Pay through the marketplace only. Payments are made through our payment partner, and a deal starts when the partner confirms payment. Do not pay a creator directly for a deal that started here.',
        ],
      },
      {
        heading: '5. Treating creators fairly',
        body: [
          'Treat creators with respect. Do not use content after the usage period or beyond the rights in the offer. Do not pressure creators to share personal contact details or to work for free.',
        ],
      },
      {
        heading: '6. What happens if you break the rules',
        body: [
          'We may close your payments, limit your account or close it, and we may keep a record of why. Amounts that are due for work already delivered stay due.',
        ],
      },
    ],
  },

  payment_terms: {
    kind: 'payment_terms',
    title: 'Payment Terms',
    summary: 'How payment, release, cancellation and refunds work. You accept these each time you pay.',
    sections: [
      {
        heading: '1. How payment works',
        body: [
          'You pay the total shown, in UAE dirhams, through our payment partner. The total includes the platform fee. A deal starts only when the partner confirms your payment. Returning to the app after paying is not confirmation by itself.',
          'We are not a bank and we do not describe your payment as a deposit with us. The payment partner processes the payment and the payout.',
        ],
      },
      {
        heading: '2. When the creator is paid',
        body: [
          'The creator is paid after you approve the content, any required live post is confirmed, and the release conditions have been met. If you do not review within the review window shown in the deal, the deal follows the platform settings that are shown to you.',
        ],
      },
      {
        heading: '3. Revisions',
        body: [
          'You may ask for the number of revisions in the offer. Extra revisions need a new offer.',
        ],
      },
      {
        heading: '4. Cancellation and refunds',
        body: [
          'If the creator does not deliver by the agreed date, or the delivered work clearly does not match the accepted offer, you may open a dispute from the deal. Where we find in your favour, the payment is refunded to you through the payment partner, less any amounts the payment partner cannot return.',
          'The Refund Policy shown in the app gives the details. A refund can take several working days to reach your account.',
        ],
      },
      {
        heading: '5. Disputes',
        body: [
          'Open a dispute from the deal. Both sides can add evidence. Our team decides and explains the decision. A person makes the decision, not an automated tool.',
        ],
      },
      {
        heading: '6. Taxes and invoices',
        body: [
          'Prices and fees are shown with the tax treatment that applies. A business that is registered for VAT must provide its Tax Registration Number. You are responsible for your own tax obligations.',
        ],
      },
    ],
  },
};

export function replaceTokens(text: string, v: LegalDocumentValues): string {
  const map: Record<string, string | null | undefined> = { company: v.company, address: v.address, law: v.law, courts: v.courts };
  return text.replace(/\{\{(company|address|law|courts)\}\}/g, (_, k: string) => (map[k]?.trim() ? map[k]!.trim() : TBC));
}

export function renderLegalDocument(kind: LegalDocKind, v: LegalDocumentValues): LegalDocument {
  const d = LEGAL_DOCUMENTS[kind];
  return {
    ...d,
    sections: d.sections.map((s) => ({ heading: s.heading, body: s.body.map((p) => replaceTokens(p, v)) })),
  };
}

/** The documents a person must accept when creating an account. */
export function signupDocuments(role: 'business' | 'creator'): LegalDocKind[] {
  return ['terms', 'privacy', role === 'creator' ? 'creator_rules' : 'business_rules'];
}
