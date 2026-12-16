/**
 * Offer builder form <-> OfferTerms mapping. Inputs are strings (TextInput); the result is
 * validated with the shared `offerTermsSchema` so client and server agree on the rules.
 * Price entry is converted from AED to fils with `parseMajorToMinor` — no fee maths here.
 */
import {
  minorToMajorString,
  offerTermsSchema,
  parseMajorToMinor,
  type DeliverableType,
  type DeliveryMode,
  type OfferTerms,
  type PackageDTO,
  type Platform,
} from '@cm/shared';

export interface OfferFormValues {
  packageId: string | null;
  platform: Platform;
  deliverableType: DeliverableType;
  deliveryMode: DeliveryMode;
  quantity: string;
  maxDurationSeconds: string;
  deadlineDays: string;
  revisionsIncluded: string;
  brandTags: string;
  hashtags: string;
  captionRequirements: string;
  disclosureText: string;
  promoCode: string;
  logoWithinSeconds: string;
  prohibitedContent: string;
  productDetails: string;
  locationDetails: string;
  usageRights: string;
  usageRightsDays: string;
  exclusivity: string;
  additionalInstructions: string;
  price: string;
  message: string;
  brandAssetUploadIds: string[];
}

export type OfferFormField = keyof OfferFormValues;
export const OFFER_FORM_FIELDS: OfferFormField[] = [
  'packageId', 'platform', 'deliverableType', 'deliveryMode', 'quantity', 'maxDurationSeconds', 'deadlineDays', 'revisionsIncluded',
  'brandTags', 'hashtags', 'captionRequirements', 'disclosureText', 'promoCode', 'logoWithinSeconds', 'prohibitedContent',
  'productDetails', 'locationDetails', 'usageRights', 'usageRightsDays', 'exclusivity', 'additionalInstructions', 'price', 'message',
  'brandAssetUploadIds',
];

const str = (n: number | null | undefined) => (n == null ? '' : String(n));

export function emptyOfferForm(): OfferFormValues {
  return {
    packageId: null,
    platform: 'instagram',
    deliverableType: 'reel',
    deliveryMode: 'posted',
    quantity: '1',
    maxDurationSeconds: '',
    deadlineDays: '7',
    revisionsIncluded: '1',
    brandTags: '',
    hashtags: '',
    captionRequirements: '',
    disclosureText: '#ad',
    promoCode: '',
    logoWithinSeconds: '',
    prohibitedContent: '',
    productDetails: '',
    locationDetails: '',
    usageRights: '',
    usageRightsDays: '',
    exclusivity: '',
    additionalInstructions: '',
    price: '',
    message: '',
    brandAssetUploadIds: [],
  };
}

export function offerFormFromPackage(pkg: PackageDTO): OfferFormValues {
  return {
    ...emptyOfferForm(),
    packageId: pkg.id,
    platform: pkg.platform,
    deliverableType: pkg.deliverableType,
    deliveryMode: pkg.deliveryMode,
    quantity: str(pkg.quantity),
    maxDurationSeconds: str(pkg.maxDurationSeconds),
    deadlineDays: str(pkg.deliveryDays),
    revisionsIncluded: str(pkg.revisionsIncluded),
    usageRights: pkg.usageRights,
    usageRightsDays: str(pkg.usageRightsDays),
    price: minorToMajorString(pkg.price).replace(/\.00$/, ''),
  };
}

export function offerFormFromTerms(t: OfferTerms, message = ''): OfferFormValues {
  return {
    packageId: t.packageId ?? null,
    platform: t.platform,
    deliverableType: t.deliverableType,
    deliveryMode: t.deliveryMode,
    quantity: str(t.quantity),
    maxDurationSeconds: str(t.maxDurationSeconds),
    deadlineDays: str(t.deadlineDays),
    revisionsIncluded: str(t.revisionsIncluded),
    brandTags: t.brandTags.join(', '),
    hashtags: t.hashtags.join(', '),
    captionRequirements: t.captionRequirements ?? '',
    disclosureText: t.disclosureText ?? '',
    promoCode: t.promoCode ?? '',
    logoWithinSeconds: str(t.logoWithinSeconds),
    prohibitedContent: t.prohibitedContent ?? '',
    productDetails: t.productDetails ?? '',
    locationDetails: t.locationDetails ?? '',
    usageRights: t.usageRights,
    usageRightsDays: str(t.usageRightsDays),
    exclusivity: t.exclusivity ?? '',
    additionalInstructions: t.additionalInstructions ?? '',
    price: minorToMajorString(t.price).replace(/\.00$/, ''),
    message,
    brandAssetUploadIds: t.brandAssetUploadIds ?? [],
  };
}

/** "palmandbean, @other #x" -> ["palmandbean", "other"] (prefix symbols stripped). */
export function splitTags(input: string, prefix: '@' | '#'): string[] {
  return input
    .split(/[\s,]+/)
    .map((t) => t.trim().replace(prefix === '@' ? /^@+/ : /^#+/, ''))
    .filter(Boolean);
}

type Result = { ok: true; terms: OfferTerms; message: string | null } | { ok: false; errors: Partial<Record<OfferFormField, string>> };

const INT = /^\d+$/;

export function termsFromOfferForm(v: OfferFormValues): Result {
  const errors: Partial<Record<OfferFormField, string>> = {};
  const int = (field: OfferFormField, raw: string, required: boolean): number | null => {
    const s = raw.trim();
    if (!s) {
      if (required) errors[field] = 'Required';
      return null;
    }
    if (!INT.test(s)) {
      errors[field] = 'Enter a whole number';
      return null;
    }
    return Number(s);
  };
  const text = (raw: string) => (raw.trim() ? raw.trim() : null);

  const price = v.price.trim() ? parseMajorToMinor(v.price.trim()) : null;
  if (price == null) errors.price = v.price.trim() ? 'Enter an amount like 1200 or 1200.50' : 'Enter a price';

  const candidate = {
    packageId: v.packageId,
    platform: v.platform,
    deliverableType: v.deliverableType,
    deliveryMode: v.deliveryMode,
    quantity: int('quantity', v.quantity, true),
    maxDurationSeconds: int('maxDurationSeconds', v.maxDurationSeconds, false),
    deadlineDays: int('deadlineDays', v.deadlineDays, true),
    revisionsIncluded: int('revisionsIncluded', v.revisionsIncluded, true),
    brandTags: splitTags(v.brandTags, '@'),
    hashtags: splitTags(v.hashtags, '#'),
    captionRequirements: text(v.captionRequirements),
    disclosureText: text(v.disclosureText),
    promoCode: text(v.promoCode),
    logoWithinSeconds: int('logoWithinSeconds', v.logoWithinSeconds, false),
    prohibitedContent: text(v.prohibitedContent),
    productDetails: text(v.productDetails),
    locationDetails: text(v.locationDetails),
    usageRights: v.usageRights.trim(),
    usageRightsDays: int('usageRightsDays', v.usageRightsDays, false),
    exclusivity: text(v.exclusivity),
    additionalInstructions: text(v.additionalInstructions),
    brandAssetUploadIds: v.brandAssetUploadIds,
    price,
  };
  if (Object.keys(errors).length) return { ok: false, errors };

  const parsed = offerTermsSchema.safeParse(candidate);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = String(issue.path[0] ?? '') as OfferFormField;
      if (OFFER_FORM_FIELDS.includes(field) && !errors[field]) errors[field] = friendlyIssue(field, issue.message);
    }
    if (!Object.keys(errors).length) errors.additionalInstructions = parsed.error.issues[0]?.message ?? 'Check the offer details';
    return { ok: false, errors };
  }
  const message = v.message.trim() ? v.message.trim().slice(0, 1000) : null;
  return { ok: true, terms: parsed.data, message };
}

function friendlyIssue(field: OfferFormField, msg: string): string {
  if (field === 'usageRights') return 'Describe how the business may use the content (at least 3 characters)';
  if (/too_small|>=|at least/i.test(msg)) return msg.replace(/^Too small: expected number to be /, 'Must be ');
  return msg;
}
