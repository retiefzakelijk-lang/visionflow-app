import { describe, expect, it } from 'vitest';
import { parseBrief, scoreBusinessForCreator, scoreCreator, type MatchCandidate } from '../src/matching';

const creator = (over: Partial<MatchCandidate> = {}): MatchCandidate => ({
  categories: ['food', 'lifestyle'], primaryCategory: 'food', platforms: ['instagram'], audienceGroups: ['expats'], languages: ['English'],
  emirate: 'Dubai', text: 'Cafés, desserts and brunch spots across Dubai', startingPrice: 60000, platformPrice: 60000,
  engagementBps: 480, avgViews: 12000, uaeAudienceBps: 8000, availableForWork: true, permitVerified: false, ...over,
});

describe('parseBrief', () => {
  it('reads the category, platform and target market out of plain words', () => {
    const n = parseBrief('We are launching a new pistachio dessert and want Instagram reels to bring more locals in', { budget: 80000 });
    expect(n.categories[0]).toBe('food');
    expect(n.platform).toBe('instagram');
    expect(n.targetMarket).toBe('locals');
    expect(n.budget).toBe(80000);
    expect(n.keywords).toContain('pistachio');
    expect(n.keywords).not.toContain('launching');
  });
  it('explicit choices win over words in the brief, and an unclear brief has no category', () => {
    expect(parseBrief('something for expats', { targetMarket: 'tourists' }).targetMarket).toBe('tourists');
    expect(parseBrief('hello there').categories).toEqual([]);
    expect(parseBrief('hello there').targetMarket).toBe('everyone');
  });
  it('matches whole words only', () => {
    expect(parseBrief('pancake shop').categories).toEqual([]); // "cake" inside "pancake" does not count
    expect(parseBrief('cakes and pastries').categories).toEqual(['food']);
    expect(parseBrief('a new mobile app').categories).toEqual(['technology']);
  });
});

describe('scoreCreator', () => {
  const need = parseBrief('launching a new dessert', { budget: 80000, targetMarket: 'expats' });
  it('ranks a food creator with the right audience and price above others, and says why', () => {
    const good = scoreCreator(need, creator());
    const wrongNiche = scoreCreator(need, creator({ categories: ['fitness'], primaryCategory: 'fitness', text: 'gym' }));
    const wrongAudience = scoreCreator(need, creator({ audienceGroups: ['locals'] }));
    const tooDear = scoreCreator(need, creator({ startingPrice: 200000, platformPrice: 200000 }));
    expect(good.score).toBeGreaterThan(wrongNiche.score);
    expect(good.score).toBeGreaterThan(wrongAudience.score);
    expect(good.score).toBeGreaterThan(tooDear.score);
    expect(good.reasons.join(' ')).toMatch(/food and dining/);
    expect(good.reasons.join(' ')).toMatch(/within your AED 800 budget/);
    expect(good.reasons.join(' ')).toMatch(/expats/);
    expect(wrongNiche.cautions.join(' ')).toMatch(/Does not usually post/);
    expect(tooDear.cautions.join(' ')).toMatch(/over your budget/);
  });
  it('recommends local-audience and Arabic creators when the business wants locals', () => {
    const locals = parseBrief('dessert launch', { targetMarket: 'locals' });
    const emirati = scoreCreator(locals, creator({ audienceGroups: ['locals'], languages: ['Arabic', 'English'] }));
    const expat = scoreCreator(locals, creator({ audienceGroups: ['expats'], languages: ['English'] }));
    expect(emirati.score).toBeGreaterThan(expat.score);
    expect(emirati.reasons).toContain('Creates in Arabic');
  });
  it('stays within 0 to 100 and pushes unavailable creators down', () => {
    const s = scoreCreator(need, creator({ engagementBps: 2000, availableForWork: false }));
    expect(s.score).toBeGreaterThanOrEqual(0);
    expect(s.score).toBeLessThanOrEqual(100);
    expect(s.score).toBeLessThan(scoreCreator(need, creator({ engagementBps: 2000 })).score);
    expect(scoreCreator(parseBrief('x'), creator({ categories: [], primaryCategory: null, audienceGroups: [], startingPrice: null, platformPrice: null, engagementBps: null, uaeAudienceBps: null, text: '' })).score).toBeGreaterThanOrEqual(0);
  });
});

describe('scoreBusinessForCreator', () => {
  it('prefers businesses in the creator’s niche that want their audience', () => {
    const c = creator();
    const cafe = scoreBusinessForCreator({ categorySlug: 'food', preferredCategories: ['food'], preferredPlatforms: ['instagram'], preferredEmirates: [], targetMarket: 'expats', budgetMin: null, budgetMax: 100000, emirate: 'Dubai' }, c);
    const gym = scoreBusinessForCreator({ categorySlug: 'fitness', preferredCategories: ['fitness'], preferredPlatforms: ['tiktok'], preferredEmirates: [], targetMarket: 'locals', budgetMin: null, budgetMax: null, emirate: 'Sharjah' }, c);
    expect(cafe.score).toBeGreaterThan(gym.score);
    expect(cafe.reasons.length).toBeGreaterThan(2);
    expect(gym.score).toBe(0);
  });
});
