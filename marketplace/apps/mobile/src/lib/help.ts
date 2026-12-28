export const HELP_CATEGORIES: { value: string; label: string }[] = [
  { value: 'account', label: 'Account' },
  { value: 'offers', label: 'Offers' },
  { value: 'payments', label: 'Payments' },
  { value: 'content', label: 'Content' },
  { value: 'payouts', label: 'Payouts' },
  { value: 'disputes', label: 'Disputes' },
  { value: 'creator_profiles', label: 'Creator profiles' },
];

export const TICKET_CATEGORIES = [
  { value: 'account', label: 'Account' },
  { value: 'creator_profiles', label: 'Creator profile' },
  { value: 'offers', label: 'Offers' },
  { value: 'payments', label: 'Payments' },
  { value: 'content', label: 'Content' },
  { value: 'payouts', label: 'Payouts' },
  { value: 'disputes', label: 'Disputes' },
  { value: 'privacy', label: 'My personal data' },
  { value: 'other', label: 'Something else' },
] as const;

export type TicketCategory = (typeof TICKET_CATEGORIES)[number]['value'];

export const TICKET_STATUS: Record<string, { label: string; tone: 'info' | 'warning' | 'neutral' | 'danger' }> = {
  open: { label: 'Open', tone: 'info' },
  pending_user: { label: 'Waiting for you', tone: 'warning' },
  escalated: { label: 'Escalated', tone: 'danger' },
  closed: { label: 'Closed', tone: 'neutral' },
};

export function categoryLabel(value: string): string {
  return TICKET_CATEGORIES.find((c) => c.value === value)?.label ?? value;
}

/** Splits a plain-text help article into paragraphs and bullet lists for rendering. */
export function articleBlocks(body: string): ({ kind: 'p'; text: string } | { kind: 'list'; items: string[] } | { kind: 'h'; text: string })[] {
  const out: ({ kind: 'p'; text: string } | { kind: 'list'; items: string[] } | { kind: 'h'; text: string })[] = [];
  for (const chunk of body.replace(/\r\n/g, '\n').split(/\n{2,}/)) {
    const lines = chunk.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    if (lines.every((l) => /^([-*•]|\d+[.)])\s+/.test(l))) {
      out.push({ kind: 'list', items: lines.map((l) => l.replace(/^([-*•]|\d+[.)])\s+/, '')) });
    } else if (lines.length === 1 && /^#{1,3}\s+/.test(lines[0]!)) {
      out.push({ kind: 'h', text: lines[0]!.replace(/^#{1,3}\s+/, '') });
    } else {
      out.push({ kind: 'p', text: lines.join(' ') });
    }
  }
  return out;
}
