/**
 * Automated checks run on every content submission, against the ACTUAL agreed terms.
 *
 * Only objective, rule-based items can be "blocking": a missing required hashtag, tag, offer
 * code or disclosure, a video over the agreed length, or the wrong platform. When the
 * platform's settings allow it, a blocking failure returns the submission to the creator
 * with a report. Judgement items (how the product looks, caption wording, prohibited
 * claims) are never decided here; they stay with the business reviewer. Spelling is
 * advisory unless the platform settings make it blocking.
 *
 * Item keys match buildReviewChecklist() so the business sees the same items pre-filled.
 */
import { PLATFORM_LABELS } from './constants';
import type { OfferTerms } from './schemas';

export type CheckStatus = 'pass' | 'fail' | 'manual' | 'not_checked';

export interface AutomatedCheckItem {
  key: string;
  label: string;
  status: CheckStatus;
  /** A failed blocking item stops the submission from going to the business (if enabled). */
  blocking: boolean;
  /** What to change, in plain words. Null when there is nothing to say. */
  detail: string | null;
}

export interface SpellingIssue {
  word: string;
  suggestions: string[];
}

export interface AutomatedCheckReport {
  version: 1;
  checkedAt: string;
  /** declined: a blocking rule failed. needs_review: passed the rules; a person reviews the rest. */
  outcome: 'declined' | 'needs_review';
  items: AutomatedCheckItem[];
  spelling: { status: 'checked' | 'not_available'; blocking: boolean; issues: SpellingIssue[] };
  /** Plain-text report suitable for a notification or email. */
  summary: string;
}

export interface ContentCheckInput {
  caption: string | null | undefined;
  platform: string;
  durationSeconds: number | null | undefined;
}

export interface ContentCheckOptions {
  /** Returns misspelled words among `words`. Omit when no dictionary is available. */
  spellCheck?: (words: string[]) => SpellingIssue[];
  blockOnSpelling?: boolean;
  now?: Date;
}

/** Common advertising disclosure markers, matched case-insensitively. */
export const DISCLOSURE_MARKERS = ['#ad', '#advert', '#advertisement', '#sponsored', '#paidpartnership', '#paidpromotion', 'paid partnership', 'إعلان', '#اعلان', '#إعلان'];

const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
const bare = (s: string) => s.trim().replace(/^[@#]+/, '');
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** True if `caption` contains `prefix + value` as a whole token (e.g. "#dubaieats", not "#dubaieatsout"). */
function hasToken(caption: string, prefix: '@' | '#', value: string): boolean {
  const re = new RegExp(`(^|[^\\p{L}\\p{N}_])${esc(prefix + bare(value))}(?![\\p{L}\\p{N}_])`, 'iu');
  return re.test(caption);
}

function list(items: string[]) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** Words worth spell-checking: plain words of 3+ letters, minus tags, links, codes and brief vocabulary. */
export function spellCheckCandidates(caption: string, terms: Pick<OfferTerms, 'brandTags' | 'hashtags' | 'promoCode' | 'disclosureText'>): string[] {
  const allowed = new Set(
    [...terms.brandTags, ...terms.hashtags, terms.promoCode ?? '', terms.disclosureText ?? '']
      .flatMap((s) => s.split(/[\s_.\-@#]+/))
      .map((w) => w.toLowerCase())
      .filter(Boolean),
  );
  const text = caption
    .replace(/https?:\/\/\S+|www\.\S+/gi, ' ')
    .replace(/[@#][\p{L}\p{N}_.]+/gu, ' ');
  const words = text.match(/\p{L}+(?:['’]\p{L}+)*/gu) ?? [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const w of words) {
    if (w.length < 3) continue;
    if (!/^[A-Za-z'’]+$/.test(w)) continue; // Latin script only; other scripts are not spell-checked
    if (w === w.toUpperCase()) continue; // acronyms and shouting
    if (allowed.has(w.toLowerCase())) continue;
    const key = w.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(w);
  }
  return out;
}

export function runContentChecks(terms: OfferTerms, input: ContentCheckInput, opts: ContentCheckOptions = {}): AutomatedCheckReport {
  const caption = input.caption ?? '';
  const posted = terms.deliveryMode === 'posted';
  const items: AutomatedCheckItem[] = [];
  const isVideo = ['reel', 'tiktok_video', 'youtube_short', 'youtube_integration', 'story_set', 'ugc_video'].includes(terms.deliverableType);

  // Format: the platform is objective; the rest of the format is for the reviewer.
  if (input.platform !== terms.platform) {
    items.push({
      key: 'format',
      label: 'Platform matches the deal',
      status: 'fail',
      blocking: true,
      detail: `This deal is for ${PLATFORM_LABELS[terms.platform]}, but the content was submitted for ${PLATFORM_LABELS[input.platform as keyof typeof PLATFORM_LABELS] ?? input.platform}.`,
    });
  } else {
    items.push({ key: 'format', label: 'Platform matches the deal', status: 'pass', blocking: true, detail: null });
  }

  if (terms.maxDurationSeconds) {
    if (input.durationSeconds == null) {
      items.push({
        key: 'duration',
        label: `Video is ${terms.maxDurationSeconds} seconds or less`,
        status: isVideo ? 'not_checked' : 'manual',
        blocking: false,
        detail: isVideo ? 'The video length could not be read from the file. The business will check it.' : null,
      });
    } else if (input.durationSeconds > terms.maxDurationSeconds) {
      items.push({
        key: 'duration',
        label: `Video is ${terms.maxDurationSeconds} seconds or less`,
        status: 'fail',
        blocking: true,
        detail: `The video is ${Math.round(input.durationSeconds)} seconds. Shorten it to ${terms.maxDurationSeconds} seconds or less.`,
      });
    } else {
      items.push({ key: 'duration', label: `Video is ${terms.maxDurationSeconds} seconds or less`, status: 'pass', blocking: true, detail: null });
    }
  }

  // Caption rules are objective when the creator posts. For UGC the business writes the caption.
  const captionRule = (key: string, label: string, missing: string[], fix: string) => {
    if (!posted) {
      items.push({ key, label, status: 'manual', blocking: false, detail: 'UGC only: the business adds this when it posts.' });
    } else if (missing.length) {
      items.push({ key, label, status: 'fail', blocking: true, detail: fix });
    } else {
      items.push({ key, label, status: 'pass', blocking: true, detail: null });
    }
  };

  if (terms.brandTags.length) {
    const missing = terms.brandTags.filter((t) => !hasToken(caption, '@', t)).map((t) => `@${bare(t)}`);
    captionRule('brand_tags', `Caption tags ${terms.brandTags.map((t) => `@${bare(t)}`).join(', ')}`, missing, `Add ${list(missing)} to the caption.`);
  }
  if (terms.hashtags.length) {
    const missing = terms.hashtags.filter((t) => !hasToken(caption, '#', t)).map((t) => `#${bare(t)}`);
    captionRule('hashtags', `Required hashtags ${terms.hashtags.map((t) => `#${bare(t)}`).join(' ')}`, missing, `Add the missing hashtag${missing.length > 1 ? 's' : ''} ${list(missing)} to the caption.`);
  }
  if (terms.promoCode) {
    const ok = norm(caption).includes(norm(terms.promoCode));
    captionRule('promo_code', `Offer code ${terms.promoCode} in the caption`, ok ? [] : [terms.promoCode], `Add the offer code ${terms.promoCode} to the caption.`);
  }
  if (terms.disclosureText) {
    const ok = norm(caption).includes(norm(terms.disclosureText));
    captionRule('disclosure', `Disclosure "${terms.disclosureText}"`, ok ? [] : [terms.disclosureText], `Add the agreed disclosure "${terms.disclosureText}" to the caption.`);
  } else if (posted) {
    const found = DISCLOSURE_MARKERS.some((m) => (m.startsWith('#') ? hasToken(caption, '#', m) : norm(caption).includes(norm(m))));
    items.push({
      key: 'disclosure_marker',
      label: 'Paid content is labelled',
      status: found ? 'pass' : 'manual',
      blocking: false,
      detail: found ? null : 'No advertising label such as #ad was found in the caption. The brief does not set the wording; check the labelling rules that apply to this post.',
    });
  }

  if (terms.captionRequirements) {
    items.push({ key: 'caption', label: 'Required caption wording', status: 'manual', blocking: false, detail: `Reviewed by the business: "${terms.captionRequirements}"` });
  }
  if (terms.logoWithinSeconds) {
    items.push({ key: 'logo', label: `Brand logo within the first ${terms.logoWithinSeconds} seconds`, status: 'manual', blocking: false, detail: 'Reviewed by the business.' });
  }
  if (terms.prohibitedContent) {
    items.push({ key: 'prohibited', label: 'No prohibited claims or content', status: 'manual', blocking: false, detail: 'Reviewed by the business.' });
  }

  let spelling: AutomatedCheckReport['spelling'] = { status: 'not_available', blocking: false, issues: [] };
  if (opts.spellCheck && caption.trim()) {
    const issues = opts.spellCheck(spellCheckCandidates(caption, terms)).slice(0, 20);
    spelling = { status: 'checked', blocking: !!opts.blockOnSpelling && issues.length > 0, issues };
  } else if (opts.spellCheck) {
    spelling = { status: 'checked', blocking: false, issues: [] };
  }

  const blockingFails = items.filter((i) => i.blocking && i.status === 'fail');
  const outcome: AutomatedCheckReport['outcome'] = blockingFails.length || spelling.blocking ? 'declined' : 'needs_review';
  return { version: 1, checkedAt: (opts.now ?? new Date()).toISOString(), outcome, items, spelling, summary: summarise(outcome, items, spelling) };
}

function spellingLine(issues: SpellingIssue[]) {
  return issues.map((s) => (s.suggestions.length ? `"${s.word}" (did you mean "${s.suggestions[0]}"?)` : `"${s.word}"`)).join(', ');
}

function summarise(outcome: AutomatedCheckReport['outcome'], items: AutomatedCheckItem[], spelling: AutomatedCheckReport['spelling']): string {
  const fixes = items.filter((i) => i.blocking && i.status === 'fail').map((i) => i.detail!);
  if (spelling.blocking) fixes.push(`Fix the spelling of ${spellingLine(spelling.issues)}.`);
  const advice = items.filter((i) => !i.blocking && (i.status === 'manual' || i.status === 'not_checked') && i.key === 'disclosure_marker').map((i) => i.detail!);
  if (!spelling.blocking && spelling.issues.length) advice.push(`Check the spelling of ${spellingLine(spelling.issues)}.`);
  const lines: string[] = [];
  if (outcome === 'declined') {
    lines.push(`Not sent for review yet. Change ${fixes.length === 1 ? 'this' : `these ${fixes.length} things`} and submit again:`);
    lines.push(...fixes.map((f) => `- ${f}`));
  } else {
    lines.push('The automatic checks passed. The business now reviews the content.');
  }
  if (advice.length) {
    lines.push('Also check:');
    lines.push(...advice.map((a) => `- ${a}`));
  }
  return lines.join('\n');
}
