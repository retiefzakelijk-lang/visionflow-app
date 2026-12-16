import {
  DEAL_LIST_GROUPS,
  DEAL_LIST_GROUP_LABELS,
  type DealListGroup,
  type DealStatus,
  type DealSummaryDTO,
} from '@cm/shared';
import type { Tone } from '@/theme/tokens';

export const GROUP_ORDER = Object.keys(DEAL_LIST_GROUPS) as DealListGroup[];

export function groupForStatus(status: DealStatus): DealListGroup | null {
  for (const g of GROUP_ORDER) {
    if ((DEAL_LIST_GROUPS[g] as readonly DealStatus[]).includes(status)) return g;
  }
  return null;
}

export interface DealSection {
  key: DealListGroup | 'needs_action';
  title: string;
  data: DealSummaryDTO[];
}

/**
 * Groups deals for the list: a "Needs your action" section first (server's `needsMyAction`),
 * then the remaining deals by DEAL_LIST_GROUPS order. Each deal appears exactly once.
 * Within a section, most recently updated first.
 */
export function groupDeals(items: readonly DealSummaryDTO[]): DealSection[] {
  const byUpdated = (a: DealSummaryDTO, b: DealSummaryDTO) => b.updatedAt.localeCompare(a.updatedAt);
  const sections: DealSection[] = [];
  const action = items.filter((d) => d.needsMyAction).sort(byUpdated);
  if (action.length) sections.push({ key: 'needs_action', title: 'Needs your action', data: action });
  const rest = items.filter((d) => !d.needsMyAction);
  for (const g of GROUP_ORDER) {
    const data = rest.filter((d) => groupForStatus(d.status) === g).sort(byUpdated);
    if (data.length) sections.push({ key: g, title: DEAL_LIST_GROUP_LABELS[g], data });
  }
  const unknown = rest.filter((d) => groupForStatus(d.status) === null);
  if (unknown.length) sections.push({ key: 'cancelled', title: 'Other', data: unknown.sort(byUpdated) });
  return sections;
}

/** Colour semantics (spec §5.1): green = paid/success, amber = waiting, red = error/dispute. */
export function dealTone(status: DealStatus): Tone {
  switch (status) {
    case 'completed':
    case 'payment_funded':
    case 'content_approved':
    case 'live_post_confirmed':
      return 'success';
    case 'disputed':
    case 'on_hold':
      return 'danger';
    case 'cancelled':
    case 'expired':
    case 'refunded':
    case 'draft':
      return 'neutral';
    case 'accepted_pending_payment':
    case 'payment_pending':
    case 'business_review':
    case 'changes_requested':
    case 'live_post_submitted':
    case 'counter_offered':
    case 'offer_sent':
      return 'warning';
    default:
      return 'info';
  }
}

export interface FilterTab {
  key: DealListGroup | 'all';
  label: string;
  count: number;
}

/** Filter tabs for the deals list; hides empty groups except "All". */
export function filterTabs(counts: Partial<Record<DealListGroup, number>> | undefined): FilterTab[] {
  const total = GROUP_ORDER.reduce((a, g) => a + (counts?.[g] ?? 0), 0);
  const tabs: FilterTab[] = [{ key: 'all', label: 'All', count: total }];
  for (const g of GROUP_ORDER) {
    const n = counts?.[g] ?? 0;
    if (n > 0) tabs.push({ key: g, label: DEAL_LIST_GROUP_LABELS[g], count: n });
  }
  return tabs;
}
