import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { AssistantConversationDTO, AssistantMessageDTO } from '@cm/shared';
import type { AssistantModel, AssistantModelInput } from '../src/providers/assistant-model';
import { agreedDeal, call, createAdmin, createBusiness, createCreator, expectOk, setupApp } from './helpers';

let app: FastifyInstance;
let admin: Awaited<ReturnType<typeof createAdmin>>;
let business: Awaited<ReturnType<typeof createBusiness>>;
let creator: Awaited<ReturnType<typeof createCreator>>;
let dealRef: string;

type Reply = { question: AssistantMessageDTO; reply: AssistantMessageDTO };
const ask = (token: string, message: string) => call<Reply>(app, 'POST', '/v1/assistant/messages', token, { message });

beforeAll(async () => {
  app = await setupApp();
  admin = await createAdmin(app);
  business = await createBusiness(app);
  creator = await createCreator(app, admin);
  dealRef = (await agreedDeal(app, business, creator)).reference;
});
afterAll(async () => app?.close());

describe('help assistant without an AI model', () => {
  it('answers from the help articles and names its sources', async () => {
    const r = await expectOk(ask(business.token, 'How much commission do you take?'));
    expect(r.reply.method).toBe('help_articles');
    expect(r.reply.content).toMatch(/included in the agreed price/);
    expect(r.reply.sources[0]!.slug).toBe('fees');
    expect(r.reply.needsHuman).toBe(false);
    expect(r.question.content).toBe('How much commission do you take?');

    const declined = await expectOk(ask(creator.token, 'why was my video rejected?'));
    expect(declined.reply.sources.map((s) => s.slug)).toContain('content-checks');
  });

  it('uses the person’s own account for questions about their deals, and nobody else’s', async () => {
    const r = await expectOk(ask(business.token, 'What is the status of my deal?'));
    expect(r.reply.content).toContain(dealRef);
    const stranger = await createBusiness(app, { legal: 'none' });
    const other = await expectOk(ask(stranger.token, 'What is the status of my deal?'));
    expect(other.reply.content).not.toContain(dealRef);
    expect(other.reply.content).toMatch(/no deals yet/);
    const verify = await expectOk(ask(stranger.token, 'Why can I not pay? Am I verified?'));
    expect(verify.reply.content).toMatch(/Business verification: not submitted yet/);
  });

  it('hands refunds and disputes to a person and admits when it does not know', async () => {
    const refund = await expectOk(ask(business.token, `I want a refund for ${dealRef}`));
    expect(refund.reply.needsHuman).toBe(true);
    expect(refund.reply.content).toMatch(/cannot decide/);
    expect(refund.reply.content).not.toMatch(/refund (has been|is) (approved|issued)/i);
    const unknown = await expectOk(ask(business.token, 'What is the weather in Paris?'));
    expect(unknown.reply.needsHuman).toBe(true);
    expect(unknown.reply.sources).toEqual([]);
    expect(unknown.reply.content).toMatch(/do not have an answer/);
  });

  it('keeps each person’s conversation private and lets them clear it', async () => {
    const mine = await expectOk(call<AssistantConversationDTO>(app, 'GET', '/v1/assistant/messages', business.token));
    expect(mine.aiAnswers).toBe(false);
    expect(mine.messages.length).toBeGreaterThanOrEqual(6);
    expect(mine.messages[0]!.role).toBe('user');
    expect(mine.messages[1]!.role).toBe('assistant');
    expect(mine.suggestions.length).toBeGreaterThan(0);
    const theirs = await expectOk(call<AssistantConversationDTO>(app, 'GET', '/v1/assistant/messages', creator.token));
    expect(theirs.messages.some((m) => m.content.includes('commission'))).toBe(false);

    expect((await call(app, 'DELETE', '/v1/assistant/messages', creator.token)).status).toBe(204);
    expect((await expectOk(call<AssistantConversationDTO>(app, 'GET', '/v1/assistant/messages', creator.token))).messages).toEqual([]);
    expect((await expectOk(call<AssistantConversationDTO>(app, 'GET', '/v1/assistant/messages', business.token))).messages.length).toBe(mine.messages.length);
  });

  it('refuses signed-out callers, staff and empty messages', async () => {
    expect((await call(app, 'POST', '/v1/assistant/messages', undefined, { message: 'hello there' })).status).toBe(401);
    expect((await ask(admin.token, 'hello there')).status).toBe(403);
    expect((await ask(business.token, ' ')).status).toBe(400);
    expect((await ask(business.token, 'x'.repeat(1001))).status).toBe(400);
  });
});

describe('help assistant with an AI model', () => {
  it('is used only when an admin turns it on, sees only the asker’s account, and falls back when it fails', async () => {
    const original = app.ctx.assistantModel;
    const seen: AssistantModelInput[] = [];
    const fake: AssistantModel = {
      configured: true,
      answer: async (input) => {
        seen.push(input);
        return { answer: 'The fee is included in the price you agree.', articleSlugs: ['fees', 'not-a-real-article'], needsHuman: false };
      },
    };
    app.ctx.assistantModel = fake;
    try {
      let r = await expectOk(ask(business.token, 'How do fees work?'));
      expect(r.reply.method).toBe('help_articles');
      expect(seen).toHaveLength(0);

      expect((await call(app, 'PUT', '/v1/admin/settings/assistant', business.token, { aiAnswers: true })).status).toBe(403);
      await expectOk(call(app, 'PUT', '/v1/admin/settings/assistant', admin.token, { aiAnswers: true }));
      r = await expectOk(ask(business.token, 'How do fees work?'));
      expect(r.reply.method).toBe('ai');
      expect(r.reply.content).toBe('The fee is included in the price you agree.');
      expect(r.reply.sources).toEqual([{ slug: 'fees', title: 'Platform fees' }]);
      const input = seen[0]!;
      expect(input.role).toBe('business');
      expect(input.accountFacts.join(' ')).toContain(dealRef);
      expect(input.platformFacts.join(' ')).toMatch(/8%, included in the agreed price/);
      expect(input.platformFacts.join(' ')).toMatch(/sandbox/);
      expect(input.history.length).toBeGreaterThan(0);
      expect(input.history.length).toBeLessThanOrEqual(10);

      // Another account's question never carries this business's deals.
      const stranger = await createBusiness(app, { legal: 'none' });
      await expectOk(ask(stranger.token, 'How do fees work?'));
      expect(seen[1]!.accountFacts.join(' ')).not.toContain(dealRef);
      expect(seen[1]!.history).toEqual([]);

      // Refund questions are always marked for a person, whatever the model says.
      r = await expectOk(ask(business.token, 'Can I get a refund?'));
      expect(r.reply.needsHuman).toBe(true);

      app.ctx.assistantModel = { configured: true, answer: () => Promise.reject(new Error('model unavailable')) };
      r = await expectOk(ask(business.token, 'How much commission do you take?'));
      expect(r.reply.method).toBe('help_articles');
      expect(r.reply.sources[0]!.slug).toBe('fees');
    } finally {
      app.ctx.assistantModel = original;
      await expectOk(call(app, 'PUT', '/v1/admin/settings/assistant', admin.token, { aiAnswers: false }));
    }
  });
});
