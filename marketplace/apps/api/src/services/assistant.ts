import {
  accountTopics,
  formatAED,
  needsHuman,
  nextStepLabel,
  rankArticles,
  type AssistantConversationDTO,
  type AssistantMessageDTO,
  type DealStatus,
} from '@cm/shared';
import type { AppContext, AuthUser } from '../context';
import type { Sql } from '../db';
import { track } from '../lib/analytics';
import { iso } from '../lib/format';
import { legalProfile } from './legal';
import { paymentMode } from './payments';
import { getFeeSettings, getSetting } from './settings';

const HISTORY_FOR_MODEL = 10;
const MAX_STORED = 200;

const SUGGESTIONS: Record<'business' | 'creator', string[]> = {
  business: ['How do I find the right influencers?', 'What does the platform fee cost me?', 'What happens after I pay?', 'What do I need to verify my business?'],
  creator: ['When do I get paid?', 'Why was my video declined?', 'How do businesses find me?', 'What do I need to verify my identity?'],
};

interface Row { id: string; role: 'user' | 'assistant'; content: string; method: 'help_articles' | 'ai' | null; sources: { slug: string; title: string }[]; needs_human: boolean; created_at: Date }
const toDTO = (r: Row): AssistantMessageDTO => ({ id: r.id, role: r.role, content: r.content, method: r.method, sources: r.sources ?? [], needsHuman: r.needs_human, createdAt: iso(r.created_at)! });

async function aiOn(ctx: AppContext, sql: Sql) {
  return ctx.assistantModel.configured && (await getSetting(sql, 'assistant')).aiAnswers;
}

export async function conversation(ctx: AppContext, user: AuthUser): Promise<AssistantConversationDTO> {
  const rows = await ctx.db.sql.many<Row>(`SELECT * FROM (SELECT * FROM assistant_messages WHERE user_id=$1 ORDER BY created_at DESC, role LIMIT 60) m ORDER BY created_at, role DESC`, [user.id]);
  return { messages: rows.map(toDTO), aiAnswers: await aiOn(ctx, ctx.db.sql), suggestions: SUGGESTIONS[user.role === 'creator' ? 'creator' : 'business'] };
}

/** Facts about the platform as it is configured right now. */
async function platformFacts(ctx: AppContext, sql: Sql): Promise<string[]> {
  const [fees, release, brand, legal] = await Promise.all([getFeeSettings(sql), getSetting(sql, 'payout_release'), getSetting(sql, 'brand'), getSetting(sql, 'legal')]);
  const pct = `${(fees.commissionBps / 100).toFixed(fees.commissionBps % 100 ? 1 : 0)}%`;
  const feeLine = {
    creator_pays_fee: `The platform fee is ${pct}, included in the agreed price. The business pays the agreed price; the creator receives the price minus the fee.`,
    business_pays_fee: `The platform fee is ${pct}, added to the agreed price at checkout and paid by the business.`,
    split_fee: `The platform fee is ${pct}, shared between the business and the creator as shown on each offer.`,
    platform_absorbs_fee: 'There is currently no platform fee.',
  }[fees.mode as string] ?? `The platform fee is ${pct}; each offer shows who pays it.`;
  return [
    feeLine,
    release.creatorCashOut
      ? `After approval there is a hold of ${release.holdDays} day${release.holdDays === 1 ? '' : 's'}; then the creator can cash out from the Wallet.`
      : 'Payouts are started by our team after approval and release checks.',
    paymentMode(ctx) === 'sandbox' ? 'Payments are in sandbox mode: no real money moves.' : 'Payments are live.',
    `Support email: ${brand.supportEmail}. Support can also be reached from the Help tab, Contact support.`,
    `Refund policy: ${legal.refundPolicyUrl}. Terms: ${legal.termsUrl}.`,
    'Currency is AED.',
  ];
}

/** Facts about the asking person's own account only. */
export async function accountFacts(ctx: AppContext, sql: Sql, user: AuthUser): Promise<{ deals: string[]; money: string[]; verification: string[] }> {
  const out = { deals: [] as string[], money: [] as string[], verification: [] as string[] };
  if (user.role !== 'business' && user.role !== 'creator') return out;
  const isBiz = user.role === 'business';
  const owner = isBiz ? user.businessId : user.creatorId;
  if (!owner) {
    out.verification.push('Your profile is not complete yet. Finish the sign-up steps first.');
    return out;
  }
  const deals = await sql.many<{ reference: string; status: DealStatus; name: string; agreed_price: number | null; payout_available_at: Date | null; creator_payout: number | null; payout_status: string | null; pending_role: 'business' | 'creator' | null }>(
    `SELECT d.reference, d.status, ${isBiz ? 'c.display_name' : 'b.business_name'} AS name, d.agreed_price, d.payout_available_at, fc.creator_payout, po.status AS payout_status,
            (SELECT CASE WHEN ov.sender_role='business' THEN 'creator' ELSE 'business' END FROM offer_versions ov WHERE ov.deal_id=d.id AND ov.status='active') AS pending_role
       FROM deals d JOIN creator_profiles c ON c.id=d.creator_id JOIN business_profiles b ON b.id=d.business_id
       LEFT JOIN payments p ON p.deal_id=d.id AND p.status IN ('succeeded','partially_refunded')
       LEFT JOIN fee_calculations fc ON fc.id=p.fee_calculation_id
       LEFT JOIN LATERAL (SELECT status FROM payouts WHERE deal_id=d.id ORDER BY created_at DESC LIMIT 1) po ON true
      WHERE ${isBiz ? 'd.business_id' : 'd.creator_id'}=$1 AND d.status NOT IN ('cancelled','expired','draft') ORDER BY d.updated_at DESC LIMIT 12`,
    [owner],
  );
  const viewer = isBiz ? 'business' : 'creator';
  for (const d of deals) {
    out.deals.push(`${d.reference} with ${d.name}: ${nextStepLabel(d.status, viewer, d.pending_role)}`);
    if (!isBiz && d.creator_payout != null) {
      const amount = formatAED(Number(d.creator_payout));
      if (d.payout_status === 'paid') out.money.push(`${d.reference}: ${amount} paid to your bank.`);
      else if (d.payout_status === 'processing') out.money.push(`${d.reference}: ${amount} is on its way to your bank.`);
      else if (d.payout_status === 'failed') out.money.push(`${d.reference}: the payout of ${amount} failed. Check your payout account or contact support.`);
      else if (d.status === 'payout_pending' && d.payout_available_at)
        out.money.push(d.payout_available_at.getTime() <= Date.now() ? `${d.reference}: ${amount} is ready to cash out in your Wallet.` : `${d.reference}: ${amount} can be cashed out from ${d.payout_available_at.toISOString().slice(0, 10)}.`);
      else if (d.status === 'disputed' || d.status === 'on_hold') out.money.push(`${d.reference}: ${amount} is on hold while our team reviews the deal.`);
      else out.money.push(`${d.reference}: ${amount} comes to you once the work is approved.`);
    }
  }
  if (!deals.length) out.deals.push('You have no deals yet.');
  const legal = await legalProfile(ctx, sql, user);
  const label = { not_submitted: 'not submitted yet', pending: 'being checked by our team', verified: 'verified', rejected: 'not accepted; see the note on the verification screen' }[legal.status as string] ?? legal.status;
  out.verification.push(`${isBiz ? 'Business verification' : 'Identity verification'}: ${label}.`);
  for (const b of legal.blocks) out.verification.push(b);
  return out;
}

const firstSentences = (text: string, n: number) => (text.match(/[^.!?]+[.!?]+/g) ?? [text]).slice(0, n).join('').trim();

export async function ask(ctx: AppContext, user: AuthUser, question: string): Promise<{ question: AssistantMessageDTO; reply: AssistantMessageDTO }> {
  const sql = ctx.db.sql;
  const role = user.role === 'creator' ? 'creator' : 'business';
  const articles = await sql.many<{ slug: string; title: string; body: string }>(`SELECT slug, title, body FROM help_articles WHERE published ORDER BY slug`);
  const facts = await accountFacts(ctx, sql, user);
  const topics = accountTopics(question);
  const human = needsHuman(question);

  let content = '';
  let method: 'help_articles' | 'ai' = 'help_articles';
  let sources: { slug: string; title: string }[] = [];
  let handOver = human;

  if (await aiOn(ctx, sql)) {
    try {
      const history = (await sql.many<{ role: 'user' | 'assistant'; content: string }>(
        `SELECT role, content FROM (SELECT * FROM assistant_messages WHERE user_id=$1 ORDER BY created_at DESC, role LIMIT ${HISTORY_FOR_MODEL}) m ORDER BY created_at, role DESC`,
        [user.id],
      ));
      const a = await ctx.assistantModel.answer({
        question, history, articles, role,
        platformFacts: await platformFacts(ctx, sql),
        accountFacts: [...facts.verification, ...facts.deals, ...facts.money],
      });
      content = a.answer.trim().slice(0, 4000);
      // Only cite articles that exist; the model's output is treated as untrusted.
      sources = a.articleSlugs.flatMap((slug) => articles.filter((x) => x.slug === slug).map((x) => ({ slug: x.slug, title: x.title }))).slice(0, 3);
      handOver = human || a.needsHuman;
      method = 'ai';
    } catch (err) {
      ctx.log.warn(`Assistant AI answer failed; using help articles: ${(err as Error).message}`);
    }
  }

  if (!content) {
    const ranked = rankArticles(question, articles).slice(0, 3);
    const parts: string[] = [];
    if (topics.money && facts.money.length) parts.push(`Here is where your money is:\n${facts.money.map((l) => `• ${l}`).join('\n')}`);
    if (topics.deals && facts.deals.length) parts.push(`Your deals:\n${facts.deals.slice(0, 6).map((l) => `• ${l}`).join('\n')}`);
    if (topics.verification && facts.verification.length) parts.push(facts.verification.join(' '));
    if (ranked[0]) parts.push(firstSentences(ranked[0].article.body, 4));
    sources = ranked.map((r) => ({ slug: r.article.slug, title: r.article.title }));
    if (human) parts.push('I cannot decide this one. Our support team handles refunds, disputes and account decisions. Tap "Talk to a person" and include the deal reference.');
    if (!parts.length) {
      parts.push('I do not have an answer for that yet. Try asking in different words, or tap "Talk to a person" and our team will reply.');
      handOver = true;
    }
    content = parts.join('\n\n');
  }

  const saved = await ctx.db.tx(async (tx) => {
    const q = await tx.one<Row>(`INSERT INTO assistant_messages (user_id, role, content) VALUES ($1,'user',$2) RETURNING *`, [user.id, question]);
    const r = await tx.one<Row>(
      `INSERT INTO assistant_messages (user_id, role, content, method, sources, needs_human) VALUES ($1,'assistant',$2,$3,$4,$5) RETURNING *`,
      [user.id, content, method, JSON.stringify(sources), handOver],
    );
    await tx.exec(`DELETE FROM assistant_messages WHERE user_id=$1 AND id NOT IN (SELECT id FROM assistant_messages WHERE user_id=$1 ORDER BY created_at DESC, role LIMIT ${MAX_STORED})`, [user.id]);
    return { q, r };
  });
  await track(sql, ctx.cfg.ANALYTICS_HASH_SECRET, 'assistant_asked', user.id, { method, answered: sources.length > 0, handOver });
  return { question: toDTO(saved.q), reply: toDTO(saved.r) };
}

export async function clearConversation(ctx: AppContext, user: AuthUser) {
  await ctx.db.sql.exec(`DELETE FROM assistant_messages WHERE user_id=$1`, [user.id]);
}
