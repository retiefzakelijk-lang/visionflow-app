/**
 * Deal state machine. The server is the only component allowed to change deal status,
 * and it does so exclusively through `applyDealAction` (see apps/api/src/services/deals.ts).
 * Clients may call `availableActions` purely to decide which buttons to render.
 */
import type { DeliveryMode } from './constants';

export const DEAL_STATUSES = [
  'draft',
  'offer_sent',
  'counter_offered',
  'accepted_pending_payment',
  'payment_pending',
  'payment_funded',
  'in_progress',
  'content_submitted',
  'business_review',
  'changes_requested',
  'content_approved',
  'awaiting_live_post',
  'live_post_submitted',
  'live_post_confirmed',
  'payout_pending',
  'payout_processing',
  'completed',
  'disputed',
  'cancelled',
  'expired',
  'refunded',
  'on_hold',
] as const;
export type DealStatus = (typeof DEAL_STATUSES)[number];

/** Who is performing an action. `system` = server-internal (verified webhooks, schedulers). */
export type DealActor = 'business' | 'creator' | 'admin' | 'system';

export const DEAL_ACTIONS = [
  'send_offer', // draft -> offer_sent
  'counter_offer',
  'accept_offer',
  'decline_offer',
  'expire_offer',
  'start_checkout',
  'checkout_abandoned', // payment failed/cancelled -> back to accepted_pending_payment
  'confirm_payment', // system only, after verified provider event
  'start_work',
  'submit_content',
  'platform_pass_content', // admin pre-review (if enabled) -> business_review
  'begin_business_review',
  'request_changes',
  'approve_content',
  'require_live_post',
  'submit_post',
  'flag_post',
  'confirm_post',
  'release_for_payout', // admin, or system after approval when creator cash-out is on (hold applies)
  'start_payout', // system: payout created at provider
  'payout_failed', // system
  'complete', // system: payout confirmed by provider
  'open_dispute',
  'resolve_dispute', // admin, target status chosen explicitly
  'cancel',
  'refund', // system/admin after provider refund confirmed
  'hold',
  'release_hold',
] as const;
export type DealAction = (typeof DEAL_ACTIONS)[number];

interface TransitionRule {
  from: readonly DealStatus[];
  /** Target status. `dynamic` targets are resolved by `resolveTarget`. */
  to: DealStatus | 'dynamic';
  actors: readonly DealActor[];
}

/** Statuses from which a dispute may be opened (money has moved or work has started). */
export const DISPUTABLE_STATUSES: readonly DealStatus[] = [
  'payment_funded',
  'in_progress',
  'content_submitted',
  'business_review',
  'changes_requested',
  'content_approved',
  'awaiting_live_post',
  'live_post_submitted',
  'live_post_confirmed',
  'payout_pending',
];

export const TERMINAL_STATUSES: readonly DealStatus[] = ['completed', 'cancelled', 'expired', 'refunded'];

export const NEGOTIATION_STATUSES: readonly DealStatus[] = ['offer_sent', 'counter_offered'];

const PRE_FUNDING: readonly DealStatus[] = [
  'draft',
  'offer_sent',
  'counter_offered',
  'accepted_pending_payment',
  'payment_pending',
];

export const DEAL_TRANSITIONS: Record<DealAction, TransitionRule> = {
  send_offer: { from: ['draft'], to: 'offer_sent', actors: ['business', 'creator'] },
  counter_offer: { from: ['offer_sent', 'counter_offered'], to: 'counter_offered', actors: ['business', 'creator'] },
  accept_offer: { from: ['offer_sent', 'counter_offered'], to: 'accepted_pending_payment', actors: ['business', 'creator'] },
  decline_offer: { from: ['offer_sent', 'counter_offered'], to: 'cancelled', actors: ['business', 'creator'] },
  expire_offer: { from: ['offer_sent', 'counter_offered'], to: 'expired', actors: ['system'] },
  start_checkout: { from: ['accepted_pending_payment', 'payment_pending'], to: 'payment_pending', actors: ['business'] },
  checkout_abandoned: { from: ['payment_pending'], to: 'accepted_pending_payment', actors: ['system'] },
  confirm_payment: { from: ['payment_pending', 'accepted_pending_payment'], to: 'payment_funded', actors: ['system'] },
  start_work: { from: ['payment_funded'], to: 'in_progress', actors: ['creator'] },
  submit_content: { from: ['in_progress', 'changes_requested'], to: 'content_submitted', actors: ['creator'] },
  platform_pass_content: { from: ['content_submitted'], to: 'business_review', actors: ['admin'] },
  begin_business_review: { from: ['content_submitted'], to: 'business_review', actors: ['system'] },
  request_changes: { from: ['business_review'], to: 'changes_requested', actors: ['business'] },
  approve_content: { from: ['business_review'], to: 'content_approved', actors: ['business'] },
  require_live_post: { from: ['content_approved'], to: 'awaiting_live_post', actors: ['system'] },
  submit_post: { from: ['awaiting_live_post'], to: 'live_post_submitted', actors: ['creator'] },
  flag_post: { from: ['live_post_submitted'], to: 'awaiting_live_post', actors: ['business'] },
  confirm_post: { from: ['live_post_submitted'], to: 'live_post_confirmed', actors: ['business'] },
  release_for_payout: { from: ['content_approved', 'live_post_confirmed'], to: 'payout_pending', actors: ['admin', 'system'] },
  start_payout: { from: ['payout_pending'], to: 'payout_processing', actors: ['system'] },
  payout_failed: { from: ['payout_processing'], to: 'payout_pending', actors: ['system'] },
  complete: { from: ['payout_processing'], to: 'completed', actors: ['system'] },
  open_dispute: { from: DISPUTABLE_STATUSES, to: 'disputed', actors: ['business', 'creator'] },
  resolve_dispute: { from: ['disputed'], to: 'dynamic', actors: ['admin'] },
  cancel: { from: PRE_FUNDING, to: 'cancelled', actors: ['business', 'creator', 'admin'] },
  refund: { from: ['disputed', 'on_hold', 'payment_funded', 'in_progress'], to: 'refunded', actors: ['system', 'admin'] },
  hold: {
    from: DEAL_STATUSES.filter((s) => !TERMINAL_STATUSES.includes(s) && s !== 'on_hold' && s !== 'disputed'),
    to: 'on_hold',
    actors: ['admin'],
  },
  release_hold: { from: ['on_hold'], to: 'dynamic', actors: ['admin'] },
};

/** Statuses an admin may move a deal to when resolving a dispute or releasing a hold. */
export const RESOLUTION_TARGETS: readonly DealStatus[] = [
  'in_progress',
  'changes_requested',
  'business_review',
  'content_approved',
  'awaiting_live_post',
  'live_post_confirmed',
  'payout_pending',
  'cancelled',
];

export class DealTransitionError extends Error {
  constructor(
    message: string,
    readonly code: 'INVALID_TRANSITION' | 'FORBIDDEN_ACTOR' | 'INVALID_TARGET',
  ) {
    super(message);
  }
}

export interface TransitionContext {
  /** For dynamic transitions (resolve_dispute, release_hold). */
  target?: DealStatus;
  /** Status before hold/dispute, used as the default return target for release_hold. */
  previousStatus?: DealStatus | null;
}

export function canTransition(status: DealStatus, action: DealAction, actor: DealActor): boolean {
  const rule = DEAL_TRANSITIONS[action];
  return rule.from.includes(status) && rule.actors.includes(actor);
}

/** Pure function: returns the next status or throws. */
export function nextDealStatus(
  status: DealStatus,
  action: DealAction,
  actor: DealActor,
  ctx: TransitionContext = {},
): DealStatus {
  const rule = DEAL_TRANSITIONS[action];
  if (!rule.from.includes(status)) {
    throw new DealTransitionError(`Action "${action}" is not allowed while the deal is "${status}"`, 'INVALID_TRANSITION');
  }
  if (!rule.actors.includes(actor)) {
    throw new DealTransitionError(`"${actor}" cannot perform "${action}"`, 'FORBIDDEN_ACTOR');
  }
  if (rule.to !== 'dynamic') return rule.to;

  const target = ctx.target ?? (action === 'release_hold' ? ctx.previousStatus ?? undefined : undefined);
  if (!target) throw new DealTransitionError('A target status is required', 'INVALID_TARGET');
  if (action === 'resolve_dispute' && !RESOLUTION_TARGETS.includes(target)) {
    throw new DealTransitionError(`Cannot resolve a dispute to "${target}"`, 'INVALID_TARGET');
  }
  if (action === 'release_hold' && (TERMINAL_STATUSES.includes(target) || target === 'on_hold')) {
    throw new DealTransitionError(`Cannot release a hold to "${target}"`, 'INVALID_TARGET');
  }
  return target;
}

/** After content approval, which automatic step follows depends on the delivery mode. */
export function postApprovalAction(mode: DeliveryMode): DealAction | null {
  return mode === 'posted' ? 'require_live_post' : null;
}

export function isPayoutFrozen(status: DealStatus): boolean {
  return status === 'disputed' || status === 'on_hold';
}

/** Actions an actor could attempt from a given status (UI hinting only; server re-validates). */
export function availableActions(status: DealStatus, actor: DealActor): DealAction[] {
  return DEAL_ACTIONS.filter((a) => canTransition(status, a, actor));
}

/** Plain-language labels. Every status has an explanation (spec §2). */
export const DEAL_STATUS_LABELS: Record<DealStatus, string> = {
  draft: 'Draft',
  offer_sent: 'Offer sent',
  counter_offered: 'Counter-offer',
  accepted_pending_payment: 'Awaiting payment',
  payment_pending: 'Confirming payment',
  payment_funded: 'Payment confirmed',
  in_progress: 'In progress',
  content_submitted: 'Content submitted',
  business_review: 'Waiting for review',
  changes_requested: 'Changes requested',
  content_approved: 'Content approved',
  awaiting_live_post: 'Awaiting live post',
  live_post_submitted: 'Live post submitted',
  live_post_confirmed: 'Live post confirmed',
  payout_pending: 'Payout pending',
  payout_processing: 'Payout processing',
  completed: 'Completed',
  disputed: 'Disputed',
  cancelled: 'Cancelled',
  expired: 'Expired',
  refunded: 'Refunded',
  on_hold: 'On hold',
};

export const DEAL_STATUS_EXPLANATIONS: Record<DealStatus, string> = {
  draft: 'This offer has not been sent yet.',
  offer_sent: 'An offer is waiting for a response.',
  counter_offered: 'New terms were proposed and are waiting for a response.',
  accepted_pending_payment: 'Both sides agreed. The business needs to complete payment before work starts.',
  payment_pending: 'We are waiting for the payment partner to confirm the payment.',
  payment_funded: 'Payment is confirmed by our payment partner. The creator can start work.',
  in_progress: 'The creator is working on the content.',
  content_submitted: 'Content was submitted and is being checked before business review.',
  business_review: 'The business is reviewing the submitted content.',
  changes_requested: 'The business asked for changes within the agreed revisions.',
  content_approved: 'The business approved the content.',
  awaiting_live_post: 'The creator needs to publish the approved content and submit the post link.',
  live_post_submitted: 'The creator submitted the live post link. The business needs to confirm it.',
  live_post_confirmed: 'The business confirmed the post is live. Our team will check release conditions.',
  payout_pending: 'Release conditions are met. The payout is being prepared.',
  payout_processing: 'The payout has been sent to our payment partner and is being processed.',
  completed: 'The payout was confirmed and this deal is complete.',
  disputed: 'A dispute is open. Automated payments are paused while our team reviews it.',
  cancelled: 'This deal was cancelled.',
  expired: 'This offer expired before it was accepted.',
  refunded: 'The payment was refunded through our payment partner.',
  on_hold: 'Our team has paused this deal while they review it.',
};

/** Wording addressed to the party who has to act; falls back to the neutral explanation. */
const EXPLANATIONS_FOR: Record<'business' | 'creator', Partial<Record<DealStatus, string>>> = {
  business: {
    accepted_pending_payment: 'Both sides agreed. Complete the payment so the creator can start work.',
    business_review: 'The creator submitted content. Review it against the agreed checklist.',
    live_post_submitted: 'The creator submitted the live post link. Check it and confirm.',
  },
  creator: {
    accepted_pending_payment: 'Both sides agreed. Work starts once the business completes payment.',
    payment_funded: 'Payment is confirmed by our payment partner. You can start work.',
    in_progress: 'You are working on the content. Upload it when it is ready.',
    changes_requested: 'The business asked for changes within the agreed revisions. Upload a new version.',
    awaiting_live_post: 'Publish the approved content, then submit the post link.',
    payout_pending: 'Your earnings are held for a short time after approval, then you can cash out to your bank account.',
  },
};

export function statusExplanationFor(status: DealStatus, viewer: 'business' | 'creator' | 'admin'): string {
  return (viewer !== 'admin' && EXPLANATIONS_FOR[viewer][status]) || DEAL_STATUS_EXPLANATIONS[status];
}

/** Groups for the deals list filter tabs (spec §7.6). */
export const DEAL_LIST_GROUPS = {
  negotiating: ['draft', 'offer_sent', 'counter_offered'],
  awaiting_payment: ['accepted_pending_payment', 'payment_pending'],
  in_progress: ['payment_funded', 'in_progress'],
  waiting_for_review: ['content_submitted', 'business_review'],
  changes_requested: ['changes_requested'],
  approved: ['content_approved', 'awaiting_live_post'],
  live: ['live_post_submitted', 'live_post_confirmed', 'payout_pending', 'payout_processing'],
  completed: ['completed'],
  disputed: ['disputed', 'on_hold'],
  cancelled: ['cancelled', 'expired', 'refunded'],
} as const satisfies Record<string, readonly DealStatus[]>;
export type DealListGroup = keyof typeof DEAL_LIST_GROUPS;

export const DEAL_LIST_GROUP_LABELS: Record<DealListGroup, string> = {
  negotiating: 'Negotiating',
  awaiting_payment: 'Awaiting payment',
  in_progress: 'In progress',
  waiting_for_review: 'Waiting for review',
  changes_requested: 'Changes requested',
  approved: 'Approved',
  live: 'Live',
  completed: 'Completed',
  disputed: 'Disputed',
  cancelled: 'Cancelled',
};

/**
 * Next-step label shown on deal cards. `pendingOnRole` = whose turn it is in negotiation.
 */
export function nextStepLabel(
  status: DealStatus,
  viewer: 'business' | 'creator',
  pendingOnRole?: 'business' | 'creator' | null,
): string {
  const mine = (b: string, c: string) => (viewer === 'business' ? b : c);
  switch (status) {
    case 'offer_sent':
    case 'counter_offered':
      if (pendingOnRole === viewer) return status === 'counter_offered' ? 'Review counter-offer' : 'Review offer';
      return viewer === 'business' ? 'Waiting for creator' : 'Waiting for business';
    case 'accepted_pending_payment':
      return mine('Complete payment', 'Waiting for payment');
    case 'payment_pending':
      return 'Confirming payment';
    case 'payment_funded':
      return mine('Waiting for creator', 'Start work');
    case 'in_progress':
      return mine('Waiting for creator', 'Upload content');
    case 'content_submitted':
      return 'Platform check in progress';
    case 'business_review':
      return mine('Review submitted content', 'Waiting for review');
    case 'changes_requested':
      return mine('Waiting for creator', 'Submit revised content');
    case 'content_approved':
      return 'Waiting for release check';
    case 'awaiting_live_post':
      return mine('Waiting for live post', 'Publish and submit link');
    case 'live_post_submitted':
      return mine('Confirm live post', 'Waiting for confirmation');
    case 'live_post_confirmed':
      return 'Waiting for release check';
    case 'payout_pending':
      return mine('Payout in progress', 'Cash out when available');
    case 'payout_processing':
      return mine('Payout in progress', 'Payout in progress');
    case 'disputed':
      return 'Dispute under review';
    case 'on_hold':
      return 'Paused by our team';
    default:
      return DEAL_STATUS_LABELS[status];
  }
}

/** Timeline steps shown on the deal detail screen (spec §7.7). */
export const DEAL_TIMELINE_STEPS = [
  { key: 'accepted', label: 'Offer accepted', reachedAt: 'accepted_pending_payment' },
  { key: 'funded', label: 'Payment confirmed by provider', reachedAt: 'payment_funded' },
  { key: 'working', label: 'Creator working', reachedAt: 'in_progress' },
  { key: 'submitted', label: 'Content submitted', reachedAt: 'content_submitted' },
  { key: 'review', label: 'Business review', reachedAt: 'business_review' },
  { key: 'approved', label: 'Content approved', reachedAt: 'content_approved' },
  { key: 'live', label: 'Live post confirmed', reachedAt: 'live_post_confirmed' },
  { key: 'payout', label: 'Payout processing', reachedAt: 'payout_processing' },
  { key: 'completed', label: 'Completed', reachedAt: 'completed' },
] as const;

const PROGRESS_ORDER: DealStatus[] = [
  'draft',
  'offer_sent',
  'counter_offered',
  'accepted_pending_payment',
  'payment_pending',
  'payment_funded',
  'in_progress',
  'content_submitted',
  'business_review',
  'changes_requested',
  'content_approved',
  'awaiting_live_post',
  'live_post_submitted',
  'live_post_confirmed',
  'payout_pending',
  'payout_processing',
  'completed',
];

/** Index on the happy path; -1 for off-path states (disputed, cancelled, etc). */
export function progressIndex(status: DealStatus): number {
  return PROGRESS_ORDER.indexOf(status);
}

export function timelineFor(
  status: DealStatus,
  mode: DeliveryMode,
  referenceStatus?: DealStatus | null,
): { key: string; label: string; state: 'done' | 'current' | 'upcoming' }[] {
  const effective = progressIndex(status) >= 0 ? status : referenceStatus ?? status;
  const idx = progressIndex(effective);
  const steps = DEAL_TIMELINE_STEPS.filter((s) => mode === 'posted' || s.key !== 'live');
  let currentAssigned = false;
  return steps.map((s) => {
    const reached = idx >= 0 && idx >= progressIndex(s.reachedAt);
    if (reached) return { key: s.key, label: s.label, state: 'done' as const };
    if (!currentAssigned) {
      currentAssigned = true;
      return { key: s.key, label: s.label, state: 'current' as const };
    }
    return { key: s.key, label: s.label, state: 'upcoming' as const };
  });
}
