import { PLATFORMS, type Platform } from './constants';

/**
 * Match assistant: turns a business brief ("launching a new dessert", a budget, a target market)
 * into a ranked shortlist of creators, with the reasons for each pick.
 *
 * The ranking is a plain scoring function so that every recommendation can be explained and
 * tested. An AI model may help read the brief (pick out categories and keywords), but it never
 * ranks, and it has no say over prices or money.
 */

/** Who the business wants to reach. Creators declare which of these groups mostly follow them. */
export const AUDIENCE_GROUPS = ['locals', 'expats', 'tourists'] as const;
export type AudienceGroup = (typeof AUDIENCE_GROUPS)[number];
export const TARGET_MARKETS = [...AUDIENCE_GROUPS, 'everyone'] as const;
export type TargetMarket = (typeof TARGET_MARKETS)[number];

export const TARGET_MARKET_LABELS: Record<TargetMarket, string> = {
  locals: 'Locals (Emiratis)',
  expats: 'Expats',
  tourists: 'Tourists and visitors',
  everyone: 'Everyone',
};
export const AUDIENCE_GROUP_LABELS: Record<AudienceGroup, string> = {
  locals: 'Locals (Emiratis)',
  expats: 'Expats living in the UAE',
  tourists: 'Tourists and visitors',
};

/** Words that point to a category. Lower case, matched on whole words or word starts. */
const CATEGORY_WORDS: Record<string, string[]> = {
  food: ['food', 'dessert', 'cake', 'pastry', 'pastries', 'bakery', 'sweet', 'chocolate', 'ice cream', 'gelato', 'coffee', 'cafe', 'café', 'restaurant', 'menu', 'brunch', 'breakfast', 'lunch', 'dinner', 'burger', 'pizza', 'sushi', 'shawarma', 'karak', 'juice', 'drink', 'tea', 'dining', 'chef', 'iftar', 'suhoor', 'catering', 'snack', 'dish', 'taste', 'tasting'],
  beauty: ['beauty', 'skincare', 'skin care', 'makeup', 'make-up', 'salon', 'hair', 'nails', 'spa', 'facial', 'perfume', 'fragrance', 'oud', 'cosmetic', 'lashes', 'barber', 'serum'],
  fitness: ['fitness', 'gym', 'workout', 'training', 'yoga', 'pilates', 'crossfit', 'run', 'running', 'protein', 'supplement', 'sport', 'sports', 'padel', 'wellness', 'health', 'healthy'],
  fashion: ['fashion', 'clothing', 'clothes', 'abaya', 'kandura', 'dress', 'shoes', 'sneakers', 'bag', 'bags', 'jewellery', 'jewelry', 'watch', 'boutique', 'streetwear', 'modest', 'outfit'],
  lifestyle: ['lifestyle', 'home', 'decor', 'furniture', 'family', 'kids', 'parenting', 'pets', 'daily', 'vlog', 'car', 'cars', 'gift', 'gifts', 'flowers'],
  hospitality: ['hotel', 'resort', 'staycation', 'travel', 'trip', 'tour', 'tourism', 'beach club', 'desert safari', 'airline', 'holiday', 'villa', 'hospitality'],
  events: ['event', 'events', 'launch party', 'opening', 'grand opening', 'concert', 'festival', 'exhibition', 'pop-up', 'popup', 'wedding', 'conference'],
  technology: ['tech', 'technology', 'app', 'software', 'gadget', 'phone', 'laptop', 'gaming', 'game', 'ai', 'saas', 'fintech', 'crypto', 'electronics'],
  ugc: ['ugc', 'unboxing', 'testimonial', 'product video', 'product content', 'how-to', 'tutorial', 'ad creative', 'ecommerce', 'e-commerce', 'online store'],
};

const PLATFORM_WORDS: Record<Platform, string[]> = {
  instagram: ['instagram', 'insta', 'reel', 'reels', 'ig'],
  tiktok: ['tiktok', 'tik tok'],
  youtube: ['youtube', 'shorts', 'yt'],
} as Record<Platform, string[]>;

const MARKET_WORDS: Record<AudienceGroup, string[]> = {
  locals: ['local', 'locals', 'emirati', 'emiratis', 'khaleeji', 'national', 'nationals', 'arabic speaking', 'arabic-speaking'],
  expats: ['expat', 'expats', 'expatriate', 'expatriates', 'residents'],
  tourists: ['tourist', 'tourists', 'visitor', 'visitors', 'travellers', 'travelers'],
};

const STOP = new Set(['the', 'and', 'for', 'our', 'new', 'with', 'that', 'this', 'are', 'want', 'need', 'looking', 'launch', 'launching', 'post', 'posts', 'video', 'videos', 'from', 'into', 'more', 'bring', 'get', 'have', 'has', 'will', 'who', 'can', 'you', 'your', 'their', 'they', 'them', 'some', 'best', 'good', 'great', 'influencer', 'influencers', 'creator', 'creators', 'people', 'customers', 'brand', 'business', 'company', 'aed', 'budget', 'about', 'just', 'like', 'make', 'promote', 'promotion', 'campaign', 'content', 'next', 'week', 'month', 'dubai', 'uae']);

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s'-]/gu, ' ').replace(/\s+/g, ' ').trim();
/** True when `text` contains `phrase` starting at a word boundary ("cake" matches "cakes", not "pancake"). */
function hasWord(text: string, phrase: string): boolean {
  let from = 0;
  for (;;) {
    const i = text.indexOf(phrase, from);
    if (i < 0) return false;
    if (i === 0 || text[i - 1] === ' ') {
      const after = text[i + phrase.length];
      if (after === undefined || after === ' ' || after === 's' || after === '-' || after === "'") return true;
    }
    from = i + 1;
  }
}

export interface MatchNeed {
  /** Category slugs the brief points to, strongest first. */
  categories: string[];
  /** Distinctive words from the brief, used to look inside bios and portfolio captions. */
  keywords: string[];
  platform: Platform | null;
  targetMarket: TargetMarket;
  /** Budget for one creator, in fils. Null when the business gave none. */
  budget: number | null;
  emirate: string | null;
}

/** Reads a free-text brief with word lists. Works with no AI model at all. */
export function parseBrief(
  brief: string,
  given: { budget?: number | null; targetMarket?: TargetMarket | null; platform?: Platform | null; emirate?: string | null } = {},
): MatchNeed {
  const text = norm(brief);
  const hits = Object.entries(CATEGORY_WORDS)
    .map(([slug, words]) => ({ slug, n: words.filter((w) => hasWord(text, w)).length }))
    .filter((h) => h.n > 0)
    .sort((a, b) => b.n - a.n);
  const platform = given.platform ?? (PLATFORMS.find((p) => (PLATFORM_WORDS[p] ?? []).some((w) => hasWord(text, w))) ?? null);
  const market = given.targetMarket ?? (AUDIENCE_GROUPS.find((g) => MARKET_WORDS[g].some((w) => hasWord(text, w))) ?? 'everyone');
  const keywords = [...new Set(text.split(' ').filter((w) => w.length >= 4 && !STOP.has(w) && !/^\d+$/.test(w)))].slice(0, 12);
  return { categories: hits.map((h) => h.slug), keywords, platform, targetMarket: market, budget: given.budget ?? null, emirate: given.emirate ?? null };
}

export interface MatchCandidate {
  categories: string[];
  primaryCategory: string | null;
  platforms: Platform[];
  audienceGroups: AudienceGroup[];
  languages: string[];
  emirate: string;
  /** Bio plus portfolio captions and package titles. */
  text: string;
  startingPrice: number | null;
  /** Cheapest package on the requested platform, when one exists. */
  platformPrice: number | null;
  engagementBps: number | null;
  avgViews: number | null;
  uaeAudienceBps: number | null;
  availableForWork: boolean;
  permitVerified: boolean;
}

export interface MatchResult {
  /** 0 to 100. A guide to fit against this brief, not a prediction of results. */
  score: number;
  reasons: string[];
  cautions: string[];
}

const CATEGORY_NAMES: Record<string, string> = {
  food: 'food and dining', beauty: 'beauty', fitness: 'fitness', fashion: 'fashion', lifestyle: 'lifestyle',
  hospitality: 'travel and hospitality', events: 'events', technology: 'technology', ugc: 'product content (UGC)',
};
const aed = (fils: number) => `AED ${Math.round(fils / 100).toLocaleString('en-US')}`;

/**
 * Scores one creator against a need. Weights (max 100):
 *   what they post 35, who follows them 20, budget 20, brief keywords 10, engagement 10, UAE audience 5.
 */
export function scoreCreator(need: MatchNeed, c: MatchCandidate): MatchResult {
  const reasons: string[] = [];
  const cautions: string[] = [];
  let score = 0;

  // What they post
  const top = need.categories[0];
  if (need.categories.length === 0) {
    score += 15;
  } else if (top && c.primaryCategory === top) {
    score += 35;
    reasons.push(`Posts mainly about ${CATEGORY_NAMES[top] ?? top}`);
  } else {
    const shared = need.categories.find((slug) => c.categories.includes(slug));
    if (shared) {
      score += shared === top ? 26 : 16;
      reasons.push(`Also posts about ${CATEGORY_NAMES[shared] ?? shared}`);
    } else if (c.categories.includes('ugc') || c.categories.includes('lifestyle')) {
      score += 8;
      cautions.push(`Does not usually post about ${CATEGORY_NAMES[top ?? ''] ?? 'this'}`);
    } else {
      cautions.push(`Does not usually post about ${CATEGORY_NAMES[top ?? ''] ?? 'this'}`);
    }
  }

  // Who follows them
  if (need.targetMarket === 'everyone') {
    score += 12;
  } else if (c.audienceGroups.includes(need.targetMarket)) {
    score += 20;
    reasons.push(`Says their followers are mostly ${need.targetMarket === 'locals' ? 'locals' : need.targetMarket === 'expats' ? 'expats' : 'tourists and visitors'}`);
  } else if (c.audienceGroups.length === 0) {
    score += 6;
    cautions.push('Has not said who follows them');
  } else {
    cautions.push(`Followers are mostly ${c.audienceGroups.map((g) => (g === 'locals' ? 'locals' : g === 'expats' ? 'expats' : 'tourists')).join(' and ')}`);
  }
  if (need.targetMarket === 'locals' && c.languages.some((l) => l.toLowerCase() === 'arabic')) {
    score += 0; // counted below so the two parts never exceed 20
    if (!c.audienceGroups.includes('locals')) score += 5;
    reasons.push('Creates in Arabic');
  }

  // Budget
  const price = (need.platform ? c.platformPrice : null) ?? c.startingPrice;
  if (need.budget == null) {
    score += 12;
  } else if (price == null) {
    score += 4;
    cautions.push('No package price listed yet');
  } else if (price <= need.budget) {
    score += 20;
    reasons.push(`Packages from ${aed(price)}, within your ${aed(need.budget)} budget`);
  } else if (price <= need.budget * 1.25) {
    score += 9;
    cautions.push(`Packages start at ${aed(price)}, a little over your budget. You can make a lower offer.`);
  } else {
    cautions.push(`Packages start at ${aed(price)}, over your budget`);
  }

  // Platform
  if (need.platform) {
    if (c.platforms.includes(need.platform)) reasons.push(`Active on ${need.platform === 'tiktok' ? 'TikTok' : need.platform === 'youtube' ? 'YouTube' : 'Instagram'}`);
    else {
      score -= 15;
      cautions.push(`Not on ${need.platform === 'tiktok' ? 'TikTok' : need.platform === 'youtube' ? 'YouTube' : 'Instagram'}`);
    }
  }

  // Brief keywords inside their own words
  const text = norm(c.text);
  const found = need.keywords.filter((k) => hasWord(text, k));
  if (found.length) {
    score += Math.min(10, 4 + found.length * 3);
    reasons.push(`Mentions ${found.slice(0, 3).join(', ')} in their profile`);
  }

  // Engagement (creator-submitted unless verified; shown as such in the app)
  if (c.engagementBps != null) {
    if (c.engagementBps >= 600) score += 10;
    else if (c.engagementBps >= 300) score += 7;
    else if (c.engagementBps >= 150) score += 4;
    if (c.engagementBps >= 300) reasons.push(`Engagement around ${(c.engagementBps / 100).toFixed(1)}%`);
  }
  if (c.uaeAudienceBps != null && c.uaeAudienceBps >= 6000) score += 5;
  else if (c.uaeAudienceBps != null && c.uaeAudienceBps >= 3000) score += 2;

  if (need.emirate && c.emirate === need.emirate) reasons.push(`Based in ${c.emirate}`);
  if (!c.availableForWork) {
    score -= 25;
    cautions.push('Not taking new work right now');
  }
  return { score: Math.max(0, Math.min(100, Math.round(score))), reasons, cautions };
}

export interface BusinessCandidate {
  categorySlug: string | null;
  preferredCategories: string[];
  preferredPlatforms: Platform[];
  preferredEmirates: string[];
  targetMarket: TargetMarket | null;
  budgetMin: number | null;
  budgetMax: number | null;
  emirate: string;
}

/** The mirror image, for a creator's "Recommended for you": how well a business fits what they post. */
export function scoreBusinessForCreator(b: BusinessCandidate, c: Pick<MatchCandidate, 'categories' | 'primaryCategory' | 'platforms' | 'audienceGroups' | 'startingPrice' | 'emirate'>): MatchResult {
  const reasons: string[] = [];
  let score = 0;
  if (b.categorySlug && c.primaryCategory === b.categorySlug) {
    score += 40;
    reasons.push(`A ${CATEGORY_NAMES[b.categorySlug] ?? b.categorySlug} business, like what you post`);
  } else if (b.categorySlug && c.categories.includes(b.categorySlug)) {
    score += 28;
    reasons.push(`A ${CATEGORY_NAMES[b.categorySlug] ?? b.categorySlug} business, one of your niches`);
  }
  const wanted = b.preferredCategories.find((s) => c.categories.includes(s));
  if (wanted) {
    score += 20;
    reasons.push(`Looking for ${CATEGORY_NAMES[wanted] ?? wanted} creators`);
  }
  const plat = b.preferredPlatforms.find((p) => c.platforms.includes(p));
  if (plat) {
    score += 10;
    reasons.push(`Wants content on ${plat === 'tiktok' ? 'TikTok' : plat === 'youtube' ? 'YouTube' : 'Instagram'}`);
  }
  if (b.targetMarket && b.targetMarket !== 'everyone' && c.audienceGroups.includes(b.targetMarket)) {
    score += 15;
    reasons.push(`Wants to reach ${b.targetMarket === 'locals' ? 'locals' : b.targetMarket === 'expats' ? 'expats' : 'tourists'}, like your followers`);
  }
  if (b.budgetMax != null && c.startingPrice != null && c.startingPrice <= b.budgetMax) {
    score += 10;
    reasons.push('Your prices fit their usual budget');
  }
  if (b.emirate === c.emirate || b.preferredEmirates.includes(c.emirate)) {
    score += 5;
    reasons.push(`Based in ${b.emirate}`);
  }
  return { score: Math.min(100, score), reasons, cautions: [] };
}
