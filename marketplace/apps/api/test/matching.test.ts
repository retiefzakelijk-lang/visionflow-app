import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { CreatorCard, MatchCreatorsDTO, MatchRequestSummary, RecommendedBusiness } from '@cm/shared';
import type { BriefReader } from '../src/providers/brief-reader';
import { call, createAdmin, createBusiness, createCreator, expectOk, register, setupApp } from './helpers';

let app: FastifyInstance;
let admin: Awaited<ReturnType<typeof createAdmin>>;
let business: Awaited<ReturnType<typeof createBusiness>>;
type C = Awaited<ReturnType<typeof createCreator>>;
let expatFoodie: C;
let localFoodie: C;
let trainer: C;

type Err = { error: { code: string; message: string; fields?: Record<string, string> } };

async function reshape(c: C, profile: Record<string, unknown>) {
  await expectOk(call(app, 'PUT', '/v1/creator/profile', c.token, { emirate: 'Dubai', city: 'Dubai', ...profile }));
}
const match = (body: Record<string, unknown>, token = business.token) => call<MatchCreatorsDTO & Err>(app, 'POST', '/v1/match/creators', token, body);
const rank = (r: MatchCreatorsDTO, c: C) => r.matches.findIndex((m) => m.creator.id === c.creatorId);

beforeAll(async () => {
  app = await setupApp();
  admin = await createAdmin(app);
  business = await createBusiness(app);
  expatFoodie = await createCreator(app, admin, { price: 60000, legal: 'none', payoutReady: false });
  localFoodie = await createCreator(app, admin, { price: 60000, legal: 'none', payoutReady: false });
  trainer = await createCreator(app, admin, { price: 60000, legal: 'none', payoutReady: false });
  await reshape(expatFoodie, { displayName: 'Expat Foodie', bio: 'Dessert bars and pistachio everything.', languages: ['English'], categorySlugs: ['food'], audienceGroups: ['expats'] });
  await reshape(localFoodie, { displayName: 'Local Foodie', bio: 'Emirati sweets and karak.', languages: ['Arabic'], categorySlugs: ['food'], audienceGroups: ['locals'] });
  await reshape(trainer, { displayName: 'Gym Trainer', bio: 'Strength training.', languages: ['English'], categorySlugs: ['fitness'], audienceGroups: ['expats'] });
});
afterAll(async () => app?.close());

describe('match assistant', () => {
  it('ranks creators for a brief, budget and target market, and explains each pick', async () => {
    const r = await expectOk(match({ brief: 'We are launching a new pistachio dessert', budget: 80000, targetMarket: 'expats' }));
    expect(r.method).toBe('rules');
    expect(r.understood.categories[0]?.slug).toBe('food');
    expect(r.understood.budgetPerCreator).toBe(80000);
    expect(r.matches.length).toBeLessThanOrEqual(10);
    expect(rank(r, expatFoodie)).toBe(0);
    expect(rank(r, expatFoodie)).toBeLessThan(rank(r, localFoodie));
    const trainerRank = rank(r, trainer);
    expect(trainerRank === -1 || trainerRank > rank(r, localFoodie)).toBe(true);
    const top = r.matches[0]!;
    expect(top.reasons.join(' ')).toMatch(/food and dining/);
    expect(top.reasons.join(' ')).toMatch(/within your AED 800 budget/);
    expect(top.reasons.join(' ')).toMatch(/pistachio/);
    expect(top.suggestedPackage?.price).toBe(60000);
    expect(top.creator.audienceGroups).toEqual(['expats']);
    // Scores are sorted high to low.
    expect(r.matches.map((m) => m.score)).toEqual([...r.matches.map((m) => m.score)].sort((a, b) => b - a));

    const saved = await app.ctx.db.sql.one<{ method: string; target_market: string; results: { creatorId: string }[] }>(`SELECT method, target_market, results FROM match_requests WHERE id=$1`, [r.requestId]);
    expect(saved.target_market).toBe('expats');
    expect(saved.results[0]!.creatorId).toBe(expatFoodie.creatorId);
  });

  it('a business that wants locals gets the local creator first; the budget is split across the creators wanted', async () => {
    const r = await expectOk(match({ brief: 'dessert launch to bring more locals in', budget: 160000, creators: 2 }));
    expect(r.understood.targetMarket).toBe('locals'); // read from the brief itself
    expect(r.understood.budgetPerCreator).toBe(80000);
    expect(rank(r, localFoodie)).toBe(0);
    expect(r.matches[0]!.reasons).toContain('Creates in Arabic');

    const tight = await expectOk(match({ brief: 'dessert launch', budget: 30000, targetMarket: 'locals' }));
    const local = tight.matches.find((m) => m.creator.id === localFoodie.creatorId)!;
    expect(local.cautions.join(' ')).toMatch(/over your budget/);
  });

  it('builds a booking plan that never goes over the total budget', async () => {
    // Each test creator charges AED 600. AED 1,300 for 3 creators only stretches to 2.
    const r = await expectOk(match({ brief: 'new dessert menu', budget: 130000, creators: 3 }));
    expect(r.plan).not.toBeNull();
    expect(r.plan!.picks).toHaveLength(2);
    expect(r.plan!.total).toBe(120000);
    expect(r.plan!.total).toBeLessThanOrEqual(r.plan!.budget);
    expect(r.plan!.wanted).toBe(3);
    // Picks follow the ranking and use each creator's suggested package.
    expect(r.plan!.picks[0]!.creatorId).toBe(r.matches[0]!.creator.id);
    expect(r.plan!.picks[0]!.packageId).toBe(r.matches[0]!.suggestedPackage!.id);

    // No budget, no plan. A budget nobody fits, no plan.
    expect((await expectOk(match({ brief: 'new dessert menu' }))).plan).toBeNull();
    expect((await expectOk(match({ brief: 'new dessert menu', budget: 1000 }))).plan).toBeNull();
  });

  it('lists the business\'s recent briefs, without repeats, to itself only', async () => {
    await expectOk(match({ brief: 'repeat this brief', budget: 50000 }));
    await expectOk(match({ brief: 'repeat this brief', budget: 50000 }));
    const mine = await expectOk(call<{ items: MatchRequestSummary[] }>(app, 'GET', '/v1/match/requests', business.token));
    expect(mine.items.length).toBeLessThanOrEqual(5);
    expect(mine.items[0]).toMatchObject({ brief: 'repeat this brief', budget: 50000, creators: 1, targetMarket: 'everyone' });
    expect(mine.items.filter((i) => i.brief === 'repeat this brief')).toHaveLength(1);
    const other = await createBusiness(app, { legal: 'none' });
    expect((await expectOk(call<{ items: MatchRequestSummary[] }>(app, 'GET', '/v1/match/requests', other.token))).items).toEqual([]);
    expect((await call(app, 'GET', '/v1/match/requests', expatFoodie.token)).status).toBe(403);
  });

  it('refuses creators, incomplete businesses and bad input', async () => {
    expect((await match({ brief: 'dessert launch' }, expatFoodie.token)).status).toBe(403);
    const fresh = await register(app, 'business');
    const noProfile = await match({ brief: 'dessert launch' }, fresh.token);
    expect(noProfile.status).toBe(409);
    expect(noProfile.body.error.code).toBe('PROFILE_REQUIRED');
    expect((await match({ brief: 'a' })).status).toBe(400);
    expect((await match({ brief: 'dessert launch', budget: -5 })).status).toBe(400);
    expect((await match({ brief: 'dessert launch', targetMarket: 'martians' })).status).toBe(400);
    expect((await match({ brief: 'dessert launch', creators: 50 })).status).toBe(400);
  });

  it('AI brief reading is off by default, only adds known categories, and falls back to the rules when it fails', async () => {
    const original = app.ctx.briefReader;
    let calls = 0;
    const fake: BriefReader = { configured: true, read: async () => { calls += 1; return { categories: ['food', 'made-up-category'], keywords: ['Kunafa', 'DROP TABLE users;'], targetMarket: 'locals' }; } };
    app.ctx.briefReader = fake;
    try {
      // Configured but not turned on by an admin: not used.
      let r = await expectOk(match({ brief: 'something sweet and new for the family' }));
      expect(r.method).toBe('rules');
      expect(calls).toBe(0);

      // Only staff with settings permission can turn it on.
      expect((await call(app, 'PUT', '/v1/admin/settings/matching', business.token, { aiBriefReading: true })).status).toBe(403);
      await expectOk(call(app, 'PUT', '/v1/admin/settings/matching', admin.token, { aiBriefReading: true }));
      r = await expectOk(match({ brief: 'something sweet and new for the family' }));
      expect(r.method).toBe('ai_assisted');
      expect(r.understood.categories.map((c) => c.slug)).toContain('food');
      expect(r.understood.categories.map((c) => c.slug)).not.toContain('made-up-category');
      expect(r.understood.keywords).toContain('kunafa');
      expect(r.understood.keywords.join(' ')).not.toMatch(/drop/i);
      expect(r.understood.targetMarket).toBe('locals');
      // An explicit choice by the business always wins over the model's reading.
      r = await expectOk(match({ brief: 'something sweet and new for the family', targetMarket: 'expats' }));
      expect(r.understood.targetMarket).toBe('expats');

      app.ctx.briefReader = { configured: true, read: () => Promise.reject(new Error('model unavailable')) };
      r = await expectOk(match({ brief: 'new dessert' }));
      expect(r.method).toBe('rules');
      expect(r.understood.categories[0]?.slug).toBe('food');
    } finally {
      app.ctx.briefReader = original;
      await expectOk(call(app, 'PUT', '/v1/admin/settings/matching', admin.token, { aiBriefReading: false }));
    }
  });
});

describe('recommended for you', () => {
  it('shows a creator the businesses that fit what they post, and lets them say they are interested once', async () => {
    const list = await expectOk(call<{ items: RecommendedBusiness[] }>(app, 'GET', '/v1/match/businesses', expatFoodie.token));
    const cafe = list.items.find((b) => b.id === business.businessId)!;
    expect(cafe).toBeDefined();
    expect(cafe.reasons.join(' ')).toMatch(/food and dining/);
    expect(cafe.interested).toBe(false);
    // A fitness creator is not recommended a café that only wants food creators.
    const forTrainer = await expectOk(call<{ items: RecommendedBusiness[] }>(app, 'GET', '/v1/match/businesses', trainer.token));
    expect(forTrainer.items.find((b) => b.id === business.businessId)).toBeUndefined();

    await expectOk(call(app, 'POST', `/v1/match/businesses/${business.businessId}/interest`, expatFoodie.token));
    await expectOk(call(app, 'POST', `/v1/match/businesses/${business.businessId}/interest`, expatFoodie.token));
    const notes = await app.ctx.db.sql.many(`SELECT 1 FROM notifications n JOIN business_profiles b ON b.owner_user_id=n.user_id WHERE b.id=$1 AND n.type='creator_interested'`, [business.businessId]);
    expect(notes.length).toBe(1);
    const again = await expectOk(call<{ items: RecommendedBusiness[] }>(app, 'GET', '/v1/match/businesses', expatFoodie.token));
    expect(again.items.find((b) => b.id === business.businessId)!.interested).toBe(true);

    const interested = await expectOk(call<{ items: CreatorCard[] }>(app, 'GET', '/v1/match/interested', business.token));
    expect(interested.items.map((c) => c.id)).toEqual([expatFoodie.creatorId]);
  });

  it('keeps each side to its own endpoints', async () => {
    expect((await call(app, 'GET', '/v1/match/businesses', business.token)).status).toBe(403);
    expect((await call(app, 'GET', '/v1/match/interested', expatFoodie.token)).status).toBe(403);
    expect((await call(app, 'POST', `/v1/match/businesses/${business.businessId}/interest`, business.token)).status).toBe(403);
    expect((await call(app, 'POST', `/v1/match/businesses/${crypto.randomUUID()}/interest`, expatFoodie.token)).status).toBe(404);
    expect((await call(app, 'GET', '/v1/match/businesses')).status).toBe(401);
  });

  it('rejects audience groups outside the list', async () => {
    const bad = await call(app, 'PUT', '/v1/creator/profile', trainer.token, { displayName: 'Gym Trainer', emirate: 'Dubai', city: 'Dubai', categorySlugs: ['fitness'], audienceGroups: ['everyone'] });
    expect(bad.status).toBe(400);
  });
});
