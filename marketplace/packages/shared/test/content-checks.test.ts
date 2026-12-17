import { describe, expect, it } from 'vitest';
import { offerTermsSchema } from '../src/schemas';
import { runContentChecks, spellCheckCandidates } from '../src/content-checks';
import { checkPostUrl } from '../src/post-links';

const terms = offerTermsSchema.parse({
  platform: 'instagram', deliverableType: 'reel', quantity: 1, deliveryMode: 'posted', maxDurationSeconds: 45,
  deadlineDays: 7, revisionsIncluded: 1, usageRights: 'Organic only', price: 90000,
  brandTags: ['palmandbean'], hashtags: ['#dubaieats', 'brunch'], promoCode: 'PALM10', disclosureText: '#ad',
  captionRequirements: 'Mention the weekend brunch', logoWithinSeconds: 3,
});
const good = { caption: 'Weekend brunch at @palmandbean #dubaieats #brunch code PALM10 #ad', platform: 'instagram', durationSeconds: 30 };

describe('automated content checks', () => {
  it('passes a caption that meets every objective rule, leaving judgement items to the business', () => {
    const r = runContentChecks(terms, good);
    expect(r.outcome).toBe('needs_review');
    expect(r.items.filter((i) => i.status === 'fail')).toEqual([]);
    expect(r.items.find((i) => i.key === 'logo')!.status).toBe('manual');
    expect(r.items.find((i) => i.key === 'caption')!.status).toBe('manual');
  });

  it('declines with a report naming exactly what to change', () => {
    const r = runContentChecks(terms, { caption: 'Brunch at @palmandbeans #dubaieatsout', platform: 'instagram', durationSeconds: 62 });
    expect(r.outcome).toBe('declined');
    const failed = r.items.filter((i) => i.status === 'fail').map((i) => i.key);
    expect(failed).toEqual(['duration', 'brand_tags', 'hashtags', 'promo_code', 'disclosure']);
    expect(r.summary).toMatch(/62 seconds/);
    expect(r.summary).toMatch(/@palmandbean/);
    expect(r.summary).toMatch(/#dubaieats and #brunch/);
  });

  it('flags the wrong platform', () => {
    const r = runContentChecks(terms, { ...good, platform: 'tiktok' });
    expect(r.outcome).toBe('declined');
    expect(r.items[0]!.detail).toMatch(/Instagram/);
  });

  it('does not block when the video length is unknown', () => {
    const r = runContentChecks(terms, { ...good, durationSeconds: null });
    expect(r.outcome).toBe('needs_review');
    expect(r.items.find((i) => i.key === 'duration')!.status).toBe('not_checked');
  });

  it('never blocks UGC on caption rules: the business posts', () => {
    const ugc = { ...terms, deliveryMode: 'ugc_only' as const };
    const r = runContentChecks(ugc, { caption: '', platform: 'instagram', durationSeconds: 20 });
    expect(r.outcome).toBe('needs_review');
  });

  it('reports spelling as advice by default and blocks only when configured', () => {
    const spell = (w: string[]) => w.filter((x) => x === 'resturant').map((word) => ({ word, suggestions: ['restaurant'] }));
    const cap = { ...good, caption: good.caption + ' best resturant' };
    const advice = runContentChecks(terms, cap, { spellCheck: spell });
    expect(advice.outcome).toBe('needs_review');
    expect(advice.summary).toMatch(/did you mean "restaurant"/);
    const strict = runContentChecks(terms, cap, { spellCheck: spell, blockOnSpelling: true });
    expect(strict.outcome).toBe('declined');
  });

  it('suggests a disclosure when the brief sets none, without blocking', () => {
    const noDisclosure = { ...terms, disclosureText: null };
    const r = runContentChecks(noDisclosure, { ...good, caption: good.caption.replace(' #ad', '') });
    expect(r.items.find((i) => i.key === 'disclosure_marker')!.status).toBe('manual');
    expect(r.outcome).toBe('needs_review');
  });

  it('spell-checks plain words only', () => {
    expect(spellCheckCandidates('Loved the brunch at @palmandbean https://x.co #dubaieats PALM10 NYC café 2x ok', terms)).toEqual(['Loved', 'the']);
  });
});

describe('checkPostUrl', () => {
  it('accepts post links for the right platform', () => {
    expect(checkPostUrl('https://www.instagram.com/reel/C1abcDEF/', 'instagram').status).toBe('pass');
    expect(checkPostUrl('https://www.tiktok.com/@layla/video/7312345678901234567', 'tiktok').status).toBe('pass');
    expect(checkPostUrl('https://youtu.be/dQw4w9WgXcQ', 'youtube').status).toBe('pass');
    expect(checkPostUrl('https://www.youtube.com/shorts/abc123', 'youtube').status).toBe('pass');
  });
  it('rejects other platforms, profiles and http', () => {
    expect(checkPostUrl('https://www.tiktok.com/@layla/video/1', 'instagram').detail).toMatch(/not from Instagram/);
    expect(checkPostUrl('https://www.instagram.com/layla/', 'instagram').detail).toMatch(/profile/);
    expect(checkPostUrl('http://www.instagram.com/p/abc/', 'instagram').status).toBe('fail');
    expect(checkPostUrl('https://www.youtube.com/watch', 'youtube').status).toBe('fail');
    expect(checkPostUrl('not a url', 'tiktok').status).toBe('fail');
  });
});
