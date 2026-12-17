import { describe, expect, it } from 'vitest';
import { accountTopics, needsHuman, questionTerms, rankArticles } from '../src/assistant';

const articles = [
  { slug: 'fees', title: 'Platform fees', body: 'The platform fee is included in the agreed price.' },
  { slug: 'payouts', title: 'When creators get paid', body: 'Tap Cash out and our payment partner sends the money to your bank account. Wallet shows the date.' },
  { slug: 'content-checks', title: 'Why was my video declined automatically?', body: 'The app checks tags, hashtags and disclosure in the caption.' },
  { slug: 'find-my-match', title: 'Find my match: getting influencer recommendations', body: 'Describe what you are promoting and your budget.' },
];
const top = (q: string) => rankArticles(q, articles)[0]?.article.slug;

describe('rankArticles', () => {
  it('finds the right article for everyday wording', () => {
    expect(top('how much commission do you take?')).toBe('fees');
    expect(top('when can I withdraw to my bank')).toBe('payouts');
    expect(top('why was my video rejected')).toBe('content-checks');
    expect(top('can you recommend influencers for my cafe')).toBe('find-my-match');
  });
  it('returns nothing rather than a weak guess', () => {
    expect(rankArticles('hello', articles)).toEqual([]);
    expect(rankArticles('what is the weather in Paris', articles)).toEqual([]);
    expect(rankArticles('', articles)).toEqual([]);
  });
  it('expands synonyms and drops filler words', () => {
    expect(questionTerms('How do I withdraw?')).toEqual(expect.arrayContaining(['withdraw', 'cash', 'payout', 'wallet']));
    expect(questionTerms('how do you')).toEqual([]);
  });
});

describe('hand-over and account topics', () => {
  it('sends refunds, disputes and legal threats to a person', () => {
    expect(needsHuman('I want a refund for CM-1002')).toBe(true);
    expect(needsHuman('I will open a dispute')).toBe(true);
    expect(needsHuman('how do fees work')).toBe(false);
  });
  it('spots questions about the person’s own account', () => {
    expect(accountTopics('where is my money?').money).toBe(true);
    expect(accountTopics('what is the status of my deal').deals).toBe(true);
    expect(accountTopics('why can I not cash out, am I verified?').verification).toBe(true);
    expect(accountTopics('how do fees work')).toEqual({ deals: false, money: false, verification: false });
  });
});
