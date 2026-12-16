import { describe, expect, it } from 'vitest';
import { OfferRuleError, assertCanRespond } from '../src/offers';
import { buildReviewChecklist } from '../src/checklist';
import { offerTermsSchema } from '../src/schemas';
import { hasPermission } from '../src/permissions';
import { engagementBps } from '../src/engagement';

const future = new Date(Date.now() + 3600_000).toISOString();
const past = new Date(Date.now() - 1000).toISOString();

describe('offer rules', () => {
  const active = { id: 'v2', status: 'active' as const, senderRole: 'creator' as const, expiresAt: future };
  it('counterparty can respond to the active version', () => {
    expect(() => assertCanRespond(active, 'v2', 'business')).not.toThrow();
  });
  it('old version cannot be accepted', () => {
    expect(() => assertCanRespond(active, 'v1', 'business')).toThrow(/newer version/);
  });
  it('cannot accept own offer', () => {
    try {
      assertCanRespond(active, 'v2', 'creator');
      throw new Error('should throw');
    } catch (e) {
      expect((e as OfferRuleError).code).toBe('OWN_OFFER');
    }
  });
  it('expired offer cannot be accepted', () => {
    expect(() => assertCanRespond({ ...active, expiresAt: past }, 'v2', 'business')).toThrow(/expired/);
  });
});

describe('review checklist', () => {
  it('is generated from the brief, not hardcoded', () => {
    const minimal = offerTermsSchema.parse({
      platform: 'tiktok', deliverableType: 'ugc_video', quantity: 1, deliveryMode: 'ugc_only',
      deadlineDays: 7, revisionsIncluded: 1, usageRights: 'Paid ads 30 days', price: 50000,
    });
    expect(buildReviewChecklist(minimal).map((i) => i.key)).toEqual(['format', 'destination']);

    const full = offerTermsSchema.parse({
      ...minimal, deliveryMode: 'posted', maxDurationSeconds: 30, logoWithinSeconds: 5,
      brandTags: ['palmandbean'], hashtags: ['dubaieats'], disclosureText: '#ad', promoCode: 'LAYLA10',
      prohibitedContent: 'No health claims', captionRequirements: 'Mention new menu',
    });
    const keys = buildReviewChecklist(full).map((i) => i.key);
    expect(keys).toEqual(['format', 'duration', 'logo', 'brand_tags', 'hashtags', 'caption', 'disclosure', 'promo_code', 'prohibited', 'destination']);
  });
});

describe('permissions', () => {
  it('support cannot perform financial actions', () => {
    expect(hasPermission('support', [], 'finance.refund')).toBe(false);
    expect(hasPermission('support', [], 'support.manage')).toBe(true);
  });
  it('admin needs explicit grant for refunds/payouts', () => {
    expect(hasPermission('admin', [], 'finance.refund')).toBe(false);
    expect(hasPermission('admin', ['finance.refund'], 'finance.refund')).toBe(true);
    expect(hasPermission('business', ['finance.refund'], 'finance.refund')).toBe(false);
  });
});

describe('engagement', () => {
  it('is null without enough data', () => {
    expect(engagementBps({ followers: 48000, avgLikes: null, avgComments: 10 })).toBeNull();
    expect(engagementBps({ followers: 48000, avgLikes: 2200, avgComments: 104 })).toBe(480);
  });
});
