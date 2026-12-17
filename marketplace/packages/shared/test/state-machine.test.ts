import { describe, expect, it } from 'vitest';
import {
  DEAL_STATUSES,
  DealTransitionError,
  availableActions,
  canTransition,
  nextDealStatus,
  timelineFor,
} from '../src/deal-state-machine';

describe('deal state machine', () => {
  it('walks the posted happy path', () => {
    let s = nextDealStatus('draft', 'send_offer', 'business');
    s = nextDealStatus(s, 'counter_offer', 'creator');
    s = nextDealStatus(s, 'accept_offer', 'business');
    expect(s).toBe('accepted_pending_payment');
    s = nextDealStatus(s, 'start_checkout', 'business');
    s = nextDealStatus(s, 'confirm_payment', 'system');
    s = nextDealStatus(s, 'start_work', 'creator');
    s = nextDealStatus(s, 'submit_content', 'creator');
    s = nextDealStatus(s, 'begin_business_review', 'system');
    s = nextDealStatus(s, 'request_changes', 'business');
    s = nextDealStatus(s, 'submit_content', 'creator');
    s = nextDealStatus(s, 'begin_business_review', 'system');
    s = nextDealStatus(s, 'approve_content', 'business');
    s = nextDealStatus(s, 'require_live_post', 'system');
    s = nextDealStatus(s, 'submit_post', 'creator');
    s = nextDealStatus(s, 'confirm_post', 'business');
    s = nextDealStatus(s, 'release_for_payout', 'admin');
    s = nextDealStatus(s, 'start_payout', 'system');
    s = nextDealStatus(s, 'complete', 'system');
    expect(s).toBe('completed');
  });

  it('UGC-only deals can be released straight after approval', () => {
    expect(nextDealStatus('content_approved', 'release_for_payout', 'admin')).toBe('payout_pending');
  });

  it('the system can release approved work into the cash-out hold; deal parties cannot', () => {
    expect(nextDealStatus('content_approved', 'release_for_payout', 'system')).toBe('payout_pending');
    expect(nextDealStatus('live_post_confirmed', 'release_for_payout', 'system')).toBe('payout_pending');
    for (const actor of ['business', 'creator'] as const) {
      expect(canTransition('content_approved', 'release_for_payout', actor)).toBe(false);
    }
    expect(() => nextDealStatus('disputed', 'release_for_payout', 'system')).toThrow();
  });

  it('only the system can confirm payment (never a client)', () => {
    for (const actor of ['business', 'creator', 'admin'] as const) {
      expect(() => nextDealStatus('payment_pending', 'confirm_payment', actor)).toThrow(DealTransitionError);
    }
  });

  it('creator cannot start work before funding', () => {
    expect(canTransition('accepted_pending_payment', 'start_work', 'creator')).toBe(false);
    expect(canTransition('payment_pending', 'submit_content', 'creator')).toBe(false);
  });

  it('dispute freezes and only admin resolves to allowed targets', () => {
    expect(nextDealStatus('business_review', 'open_dispute', 'creator')).toBe('disputed');
    expect(() => nextDealStatus('disputed', 'release_for_payout', 'admin')).toThrow();
    expect(() => nextDealStatus('disputed', 'resolve_dispute', 'business', { target: 'in_progress' })).toThrow();
    expect(() => nextDealStatus('disputed', 'resolve_dispute', 'admin', { target: 'completed' })).toThrow();
    expect(nextDealStatus('disputed', 'resolve_dispute', 'admin', { target: 'payout_pending' })).toBe('payout_pending');
  });

  it('cannot dispute before money moves, nor cancel after', () => {
    expect(canTransition('offer_sent', 'open_dispute', 'business')).toBe(false);
    expect(canTransition('in_progress', 'cancel', 'business')).toBe(false);
  });

  it('release hold returns to previous status', () => {
    expect(nextDealStatus('on_hold', 'release_hold', 'admin', { previousStatus: 'in_progress' })).toBe('in_progress');
    expect(() => nextDealStatus('on_hold', 'release_hold', 'admin', { previousStatus: 'completed' })).toThrow();
  });

  it('terminal states have no client actions', () => {
    for (const s of ['completed', 'cancelled', 'expired', 'refunded'] as const) {
      expect(availableActions(s, 'business')).toEqual([]);
      expect(availableActions(s, 'creator')).toEqual([]);
    }
  });

  it('every status is known to the timeline', () => {
    for (const s of DEAL_STATUSES) expect(() => timelineFor(s, 'posted')).not.toThrow();
    const ugc = timelineFor('in_progress', 'ugc_only');
    expect(ugc.find((x) => x.key === 'live')).toBeUndefined();
    expect(ugc.find((x) => x.state === 'current')?.key).toBe('submitted');
  });
});

describe('statusExplanationFor', () => {
  it('addresses the acting party and falls back to neutral wording', async () => {
    const { statusExplanationFor, DEAL_STATUS_EXPLANATIONS } = await import('../src/deal-state-machine');
    expect(statusExplanationFor('in_progress', 'creator')).toMatch(/^You are working/);
    expect(statusExplanationFor('in_progress', 'business')).toBe(DEAL_STATUS_EXPLANATIONS.in_progress);
    expect(statusExplanationFor('business_review', 'admin')).toBe(DEAL_STATUS_EXPLANATIONS.business_review);
  });
});
