/**
 * Generates the content review checklist from the ACTUAL agreed deal terms (spec §9.1).
 * Nothing here is hardcoded per deal: an item appears only when the brief asks for it.
 */
import { DELIVERABLE_LABELS, PLATFORM_LABELS } from './constants';
import type { OfferTerms } from './schemas';

export interface ChecklistItem {
  key: string;
  label: string;
}

export function buildReviewChecklist(terms: OfferTerms): ChecklistItem[] {
  const items: ChecklistItem[] = [];
  items.push({
    key: 'format',
    label: `Correct format: ${terms.quantity} × ${DELIVERABLE_LABELS[terms.deliverableType]} for ${PLATFORM_LABELS[terms.platform]}`,
  });
  if (terms.maxDurationSeconds) {
    items.push({ key: 'duration', label: `Video length is ${terms.maxDurationSeconds} seconds or less` });
  }
  if (terms.logoWithinSeconds) {
    items.push({ key: 'logo', label: `Brand logo shown within the first ${terms.logoWithinSeconds} seconds` });
  }
  if (terms.brandTags.length) {
    items.push({ key: 'brand_tags', label: `Caption tags ${terms.brandTags.map(withAt).join(', ')}` });
  }
  if (terms.hashtags.length) {
    items.push({ key: 'hashtags', label: `Required hashtags included: ${terms.hashtags.map(withHash).join(' ')}` });
  }
  if (terms.captionRequirements) {
    items.push({ key: 'caption', label: 'Required caption wording included' });
  }
  if (terms.disclosureText) {
    items.push({ key: 'disclosure', label: `Disclosure included: "${terms.disclosureText}"` });
  }
  if (terms.promoCode) {
    items.push({ key: 'promo_code', label: `Offer code ${terms.promoCode} included in caption` });
  }
  if (terms.prohibitedContent) {
    items.push({ key: 'prohibited', label: 'No prohibited claims or content from the brief' });
  }
  items.push({
    key: 'destination',
    label:
      terms.deliveryMode === 'posted'
        ? `To be posted on the creator's ${PLATFORM_LABELS[terms.platform]} account`
        : 'Delivered as UGC asset only (not posted by the creator)',
  });
  return items;
}

function withAt(s: string) {
  return s.startsWith('@') ? s : `@${s}`;
}
function withHash(s: string) {
  return s.startsWith('#') ? s : `#${s}`;
}
