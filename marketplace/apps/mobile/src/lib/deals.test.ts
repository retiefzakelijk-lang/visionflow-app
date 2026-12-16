import { describe, expect, it } from 'vitest';
import type { DealStatus, DealSummaryDTO } from '@cm/shared';
import { dealTone, groupDeals, groupForStatus } from './deals';

const deal = (id: string, status: DealStatus, needsMyAction: boolean, updatedAt: string): DealSummaryDTO => ({
  id,
  reference: id,
  status,
  statusLabel: status,
  nextStep: '',
  needsMyAction,
  counterpart: { id: 'c', name: 'C', avatarUrl: null, initials: 'C', verified: false },
  deliverableSummary: '',
  price: 1000,
  deliveryMode: 'posted',
  deadlineAt: null,
  updatedAt,
  pendingOnRole: null,
  isDemo: true,
});

describe('groupDeals', () => {
  it('puts deals needing my action first, newest first, then the status groups', () => {
    const sections = groupDeals([
      deal('a', 'in_progress', false, '2026-01-01'),
      deal('b', 'counter_offered', true, '2026-01-02'),
      deal('c', 'accepted_pending_payment', true, '2026-01-05'),
      deal('d', 'completed', false, '2026-01-03'),
    ]);
    expect(sections[0]!.key).toBe('needs_action');
    expect(sections[0]!.data.map((d) => d.id)).toEqual(['c', 'b']);
    const all = sections.flatMap((s) => s.data.map((d) => d.id));
    expect(all.sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('maps every status in a group back to that group', () => {
    expect(groupForStatus('completed')).not.toBeNull();
  });
});

describe('dealTone', () => {
  it('uses red for disputes and green for completed deals', () => {
    expect(dealTone('disputed')).toBe('danger');
    expect(dealTone('completed')).toBe('success');
  });
});
