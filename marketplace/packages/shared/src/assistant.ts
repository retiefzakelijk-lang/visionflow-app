/**
 * Help assistant: finds the help articles that answer a question. Used on its own when no AI model
 * is configured, and to decide which topics a question touches.
 */

export interface AssistantArticle {
  slug: string;
  title: string;
  body: string;
}

/** Everyday words mapped to the words our articles use. */
const SYNONYMS: Record<string, string[]> = {
  money: ['payment', 'payout', 'wallet', 'paid'],
  paid: ['payout', 'payment', 'wallet'],
  pay: ['payment', 'checkout', 'fee'],
  withdraw: ['cash', 'payout', 'wallet'],
  withdrawal: ['cash', 'payout', 'wallet'],
  cashout: ['cash', 'payout', 'wallet'],
  bank: ['payout', 'wallet', 'cash'],
  commission: ['fee'],
  charge: ['fee', 'payment'],
  cost: ['fee', 'price'],
  percent: ['fee'],
  rejected: ['declined'],
  refused: ['declined'],
  declined: ['declined', 'checks'],
  video: ['content'],
  post: ['content', 'posts'],
  edit: ['revisions', 'changes'],
  redo: ['revisions', 'changes'],
  licence: ['licence', 'verification'],
  license: ['licence', 'verification'],
  kyc: ['identity', 'verification'],
  emirates: ['identity'],
  passport: ['identity'],
  permit: ['identity', 'licences'],
  verify: ['verification', 'verified', 'identity'],
  verified: ['verification', 'identity'],
  signup: ['account'],
  register: ['account'],
  login: ['sign', 'account'],
  password: ['account'],
  influencer: ['creator', 'creators', 'influencers'],
  influencers: ['creators', 'creator'],
  recommend: ['recommended', 'match'],
  recommendation: ['recommended', 'match'],
  suggest: ['match', 'recommended'],
  find: ['match', 'discover'],
  emirati: ['locals'],
  local: ['locals'],
  expat: ['expats'],
  tourist: ['tourists'],
  audience: ['follows', 'followers', 'market'],
  analytics: ['stats', 'results'],
  views: ['stats', 'results'],
  performance: ['results', 'stats'],
  cancel: ['cancelling', 'refunds'],
  refund: ['refunds'],
  complaint: ['dispute'],
  problem: ['dispute', 'support'],
  chat: ['messages'],
  test: ['sandbox'],
  fake: ['sandbox'],
  real: ['sandbox'],
};

const STOP = new Set(['the', 'and', 'for', 'are', 'but', 'not', 'you', 'your', 'can', 'how', 'what', 'when', 'where', 'why', 'who', 'does', 'did', 'has', 'have', 'with', 'that', 'this', 'from', 'will', 'would', 'should', 'could', 'they', 'them', 'there', 'here', 'get', 'got', 'please', 'help', 'need', 'want', 'about', 'any', 'all', 'its', 'was', 'were', 'been', 'being', 'much', 'many', 'long', 'take', 'takes', 'then', 'than', 'into', 'out', 'our', 'yet', 'still', 'just', 'like', 'know', 'tell', 'app', 'work', 'works']);

const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
/** Light stemming so "payouts" finds "payout" and "declining" finds "declined". */
const stem = (w: string) => (w.length > 5 ? w.replace(/(ing|ed|es|s)$/u, '') : w.length > 3 ? w.replace(/s$/u, '') : w);

export function questionTerms(question: string): string[] {
  const out = new Set<string>();
  for (const w of words(question)) {
    if (w.length < 3 || STOP.has(w)) continue;
    out.add(stem(w));
    for (const syn of SYNONYMS[w] ?? SYNONYMS[stem(w)] ?? []) out.add(stem(syn));
  }
  return [...out];
}

export interface RankedArticle<T extends AssistantArticle = AssistantArticle> {
  article: T;
  score: number;
}

/** Scores every article against the question. A word in the title counts three times a word in the body. */
export function rankArticles<T extends AssistantArticle>(question: string, articles: T[]): RankedArticle<T>[] {
  const terms = questionTerms(question);
  if (!terms.length) return [];
  return articles
    .map((article) => {
      const title = new Set(words(article.title).map(stem));
      const body = new Set(words(article.body).map(stem));
      const slug = new Set(article.slug.split('-').map(stem));
      let score = 0;
      for (const t of terms) {
        if (title.has(t) || slug.has(t)) score += 3;
        else if (body.has(t)) score += 1;
      }
      return { article, score };
    })
    .filter((r) => r.score >= 2)
    .sort((a, b) => b.score - a.score || a.article.slug.localeCompare(b.article.slug));
}

/** Topics where the assistant must hand over to a person rather than give its own answer. */
const HUMAN_TOPICS = /\b(refund|refunds|chargeback|dispute|disputes|disputed|scam|scammed|fraud|lawyer|legal action|sue|court|police|hacked|stolen|complaint|harass|harassment|threat|delete my account|close my account)\b/i;
export function needsHuman(question: string): boolean {
  return HUMAN_TOPICS.test(question);
}

/** Which parts of the person's own account a question is about. */
export function accountTopics(question: string): { deals: boolean; money: boolean; verification: boolean } {
  const q = ` ${question.toLowerCase()} `;
  const has = (...w: string[]) => w.some((x) => q.includes(x));
  return {
    deals: has(' my deal', ' my offer', ' my order', 'status', 'what next', "what's next", 'what do i do', 'waiting', 'pending', ' cm-'),
    money: has(' my money', ' my pay', 'my wallet', 'paid yet', 'get paid', 'cash out', 'cashout', 'withdraw', ' my earning', 'my balance', 'where is my'),
    verification: has('verif', 'licence', 'license', 'identity', 'approved', 'why can', "can't pay", 'cannot pay', "can't cash", 'cannot cash'),
  };
}
