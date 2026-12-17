/**
 * Content review helpers used by the automated checks.
 *
 * - SpellChecker: Hunspell English dictionary (nspell + dictionary-en), loaded lazily once.
 * - ContentAdvisor: OPTIONAL AI notes for the business reviewer. Advisory only. It never
 *   approves, declines, or touches money or disputes; it is off unless ANTHROPIC_API_KEY is set
 *   on the server and the admin turns on `content_checks.aiAdvisory`.
 */
import type { OfferTerms, SpellingIssue } from '@cm/shared';
import { z } from 'zod';

export interface SpellChecker {
  check(words: string[]): Promise<SpellingIssue[]>;
}

type NSpell = { correct(w: string): boolean; suggest(w: string): string[] };

export class HunspellSpellChecker implements SpellChecker {
  private loading: Promise<NSpell> | null = null;

  private load(): Promise<NSpell> {
    this.loading ??= (async () => {
      const [{ default: nspell }, { default: dict }] = await Promise.all([import('nspell'), import('dictionary-en')]);
      return nspell({ aff: Buffer.from(dict.aff), dic: Buffer.from(dict.dic) }) as NSpell;
    })();
    return this.loading;
  }

  async check(words: string[]): Promise<SpellingIssue[]> {
    const spell = await this.load();
    const seen = new Set<string>();
    const issues: SpellingIssue[] = [];
    for (const word of words) {
      const key = word.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      if (spell.correct(word) || spell.correct(key)) continue;
      issues.push({ word, suggestions: spell.suggest(word).slice(0, 3) });
    }
    return issues;
  }
}

// ---------------- AI advisory ----------------

export const advisoryNoteSchema = z.object({
  notes: z
    .array(
      z.object({
        topic: z.enum(['brief_fit', 'product_visibility', 'caption', 'claims', 'spelling', 'other']),
        note: z.string(),
      }),
    )
    .max(8),
  summary: z.string(),
});
export type AdvisoryNotes = z.infer<typeof advisoryNoteSchema>;

export interface AdvisoryInput {
  terms: OfferTerms;
  caption: string | null;
  platform: string;
  /** Up to 4 still images (JPEG/PNG/WebP), base64. Video frames are not extracted here. */
  images: { mediaType: 'image/jpeg' | 'image/png' | 'image/webp'; base64: string }[];
}

export interface ContentAdvisor {
  readonly configured: boolean;
  readonly name: string;
  advise(input: AdvisoryInput): Promise<AdvisoryNotes>;
}

export class NotConfiguredAdvisor implements ContentAdvisor {
  readonly configured = false;
  readonly name = 'none';
  advise(): Promise<AdvisoryNotes> {
    return Promise.reject(new Error('AI advisory is not configured'));
  }
}

const ADVISOR_SYSTEM = `You help a business review influencer content against the brief they agreed with the creator.
You give short, specific notes a person can check. You do not approve or decline content, and you never comment on payment, refunds or disputes.
Only describe what you can see in the caption and images. If something cannot be judged from them, say so.
Write plain English, one sentence per note.`;

export class ClaudeContentAdvisor implements ContentAdvisor {
  readonly configured = true;
  readonly name = 'claude';
  constructor(private readonly apiKey: string) {}

  async advise(input: AdvisoryInput): Promise<AdvisoryNotes> {
    const [{ default: Anthropic }, { betaZodOutputFormat }] = await Promise.all([
      import('@anthropic-ai/sdk'),
      import('@anthropic-ai/sdk/helpers/beta/zod'),
    ]);
    const client = new Anthropic({ apiKey: this.apiKey, timeout: 60_000, maxRetries: 1 });
    const t = input.terms;
    const brief = [
      `Platform: ${input.platform}`,
      `Deliverable: ${t.deliverableType}${t.quantity > 1 ? ` x${t.quantity}` : ''}`,
      t.brandTags.length ? `Tags to include: ${t.brandTags.join(' ')}` : null,
      t.hashtags.length ? `Hashtags to include: ${t.hashtags.join(' ')}` : null,
      t.promoCode ? `Offer code: ${t.promoCode}` : null,
      t.disclosureText ? `Disclosure: ${t.disclosureText}` : null,
      t.captionRequirements ? `Caption requirements: ${t.captionRequirements}` : null,
      t.logoWithinSeconds ? `Logo or product visible within ${t.logoWithinSeconds} seconds` : null,
      t.prohibitedContent ? `Not allowed: ${t.prohibitedContent}` : null,
      t.productDetails ? `Product: ${t.productDetails}` : null,
      t.additionalInstructions ? `Other instructions: ${t.additionalInstructions}` : null,
    ]
      .filter(Boolean)
      .join('\n');
    const response = await client.beta.messages.parse({
      model: 'claude-opus-5-5',
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: betaZodOutputFormat(advisoryNoteSchema) },
      system: ADVISOR_SYSTEM,
      messages: [
        {
          role: 'user',
          content: [
            ...input.images.slice(0, 4).map((img) => ({
              type: 'image' as const,
              source: { type: 'base64' as const, media_type: img.mediaType, data: img.base64 },
            })),
            {
              type: 'text' as const,
              text: `<brief>\n${brief}\n</brief>\n<caption>\n${input.caption ?? '(no caption)'}\n</caption>\nGive notes for the business reviewer.`,
            },
          ],
        },
      ],
    });
    if (response.stop_reason === 'refusal' || !response.parsed_output) throw new Error(`Advisory not available (${response.stop_reason})`);
    return response.parsed_output;
  }
}
