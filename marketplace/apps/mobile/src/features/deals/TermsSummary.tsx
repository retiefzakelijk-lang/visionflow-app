import { View } from 'react-native';
import { DELIVERABLE_LABELS, PLATFORM_LABELS, formatAED, type OfferTerms } from '@cm/shared';
import { KeyValue } from '@/components';
import { formatDuration, formatUsageDays } from '@/lib/format';

const tags = (xs: string[], p: string) => xs.map((x) => (x.startsWith(p) ? x : `${p}${x}`)).join(' ');

/** Read-only summary of offer / agreed terms. */
export function TermsSummary({ terms, showPrice = true, compact }: { terms: OfferTerms; showPrice?: boolean; compact?: boolean }) {
  const rows: [string, string][] = [
    ['Deliverable', `${terms.quantity} × ${DELIVERABLE_LABELS[terms.deliverableType]}`],
    ['Platform', PLATFORM_LABELS[terms.platform]],
    ['Delivery', terms.deliveryMode === 'posted' ? "Posted on the creator's channel" : 'UGC asset only (not posted)'],
    ['Deadline', `${terms.deadlineDays} day${terms.deadlineDays === 1 ? '' : 's'} after payment is confirmed`],
    ['Revisions included', String(terms.revisionsIncluded)],
  ];
  if (terms.maxDurationSeconds) rows.push(['Max video length', formatDuration(terms.maxDurationSeconds)]);
  rows.push(['Usage rights', terms.usageRights]);
  rows.push(['Usage period', formatUsageDays(terms.usageRightsDays)]);
  if (!compact) {
    if (terms.brandTags.length) rows.push(['Tag in caption', tags(terms.brandTags, '@')]);
    if (terms.hashtags.length) rows.push(['Hashtags', tags(terms.hashtags, '#')]);
    if (terms.disclosureText) rows.push(['Disclosure', terms.disclosureText]);
    if (terms.promoCode) rows.push(['Offer code', terms.promoCode]);
    if (terms.logoWithinSeconds) rows.push(['Logo shown within', `${terms.logoWithinSeconds} sec`]);
    if (terms.captionRequirements) rows.push(['Caption wording', terms.captionRequirements]);
    if (terms.productDetails) rows.push(['Product / service', terms.productDetails]);
    if (terms.locationDetails) rows.push(['Location', terms.locationDetails]);
    if (terms.prohibitedContent) rows.push(['Not allowed', terms.prohibitedContent]);
    if (terms.exclusivity) rows.push(['Exclusivity', terms.exclusivity]);
    if (terms.additionalInstructions) rows.push(['Other instructions', terms.additionalInstructions]);
    if (terms.brandAssetUploadIds?.length) rows.push(['Brand assets', `${terms.brandAssetUploadIds.length} file(s) attached`]);
  }
  if (showPrice) rows.push(['Price', formatAED(terms.price)]);
  return (
    <View>
      {rows.map(([k, v], i) => (
        <KeyValue key={k} label={k} value={v} last={i === rows.length - 1} />
      ))}
    </View>
  );
}
