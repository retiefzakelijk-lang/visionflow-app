import { progressIndex, type DealDetailDTO, type PaymentStatus } from '@cm/shared';

export type DealActionKey =
  | 'accept'
  | 'counter'
  | 'decline'
  | 'withdraw'
  | 'pay'
  | 'start_work'
  | 'upload'
  | 'review'
  | 'submit_post'
  | 'review_post'
  | 'add_stats'
  | 'dispute'
  | 'rate'
  | 'payout_setup';

export interface DealActionSpec {
  key: DealActionKey;
  label: string;
  variant: 'primary' | 'secondary' | 'destructive' | 'ghost';
}

type DealLike = Pick<
  DealDetailDTO,
  'status' | 'viewerRole' | 'availableActions' | 'activeOffer' | 'deliveryMode' | 'canRate' | 'payment' | 'counterpart' | 'revisionsUsed' | 'revisionsIncluded'
>;

/**
 * Which actions the deal screen offers. The server's `availableActions` is authoritative for
 * state-machine actions; this only decides presentation (labels, order, primary CTA).
 */
export function dealActionsFor(deal: DealLike): DealActionSpec[] {
  const role = deal.viewerRole;
  const can = (a: string) => (deal.availableActions as string[]).includes(a);
  const out: DealActionSpec[] = [];
  if (role === 'admin') return out;

  const offer = deal.activeOffer;
  const negotiating = deal.status === 'offer_sent' || deal.status === 'counter_offered';
  if (negotiating && offer && offer.status === 'active') {
    if (offer.senderRole !== role) {
      if (can('accept_offer')) out.push({ key: 'accept', label: 'Accept offer', variant: 'primary' });
      if (can('counter_offer')) out.push({ key: 'counter', label: 'Counter-offer', variant: 'secondary' });
      if (can('decline_offer')) out.push({ key: 'decline', label: 'Decline', variant: 'destructive' });
    } else if (can('cancel')) {
      out.push({ key: 'withdraw', label: 'Withdraw offer', variant: 'destructive' });
    }
  }

  if (role === 'business') {
    if ((deal.status === 'accepted_pending_payment' || deal.status === 'payment_pending') && can('start_checkout')) {
      out.push({ key: 'pay', label: deal.status === 'payment_pending' ? 'Check payment status' : 'Continue to payment', variant: 'primary' });
    }
    if (deal.status === 'business_review' && (can('approve_content') || can('request_changes'))) {
      out.push({ key: 'review', label: 'Review submitted content', variant: 'primary' });
    }
    if (deal.status === 'live_post_submitted' && can('confirm_post')) {
      out.push({ key: 'review_post', label: 'Check the live post', variant: 'primary' });
    }
  } else {
    if (deal.status === 'payment_funded' && can('start_work')) out.push({ key: 'start_work', label: 'Start work', variant: 'primary' });
    if ((deal.status === 'in_progress' || deal.status === 'changes_requested') && can('submit_content')) {
      out.push({ key: 'upload', label: deal.status === 'changes_requested' ? 'Submit revised content' : 'Upload content', variant: 'primary' });
    }
    if (deal.status === 'awaiting_live_post' && can('submit_post')) out.push({ key: 'submit_post', label: 'Submit live post link', variant: 'primary' });
    const statsAllowed = ['live_post_submitted', 'live_post_confirmed', 'payout_pending', 'payout_processing', 'completed'];
    if (deal.deliveryMode === 'posted' && statsAllowed.includes(deal.status)) {
      out.push({ key: 'add_stats', label: 'Add post stats', variant: 'secondary' });
    }
  }

  if (deal.canRate) out.push({ key: 'rate', label: 'Rate this collaboration', variant: 'secondary' });
  if (can('open_dispute')) out.push({ key: 'dispute', label: 'Open a dispute', variant: 'ghost' });
  return out;
}

/** The four release states the spec requires to be shown separately (spec §7.7). */
export function releaseStates(deal: Pick<DealDetailDTO, 'status' | 'deliveryMode' | 'postLinks' | 'payout' | 'timeline'>) {
  const done = (key: string) => deal.timeline.find((t) => t.key === key)?.state === 'done';
  return [
    { key: 'approved', label: 'Content approved', done: done('approved') },
    ...(deal.deliveryMode === 'posted'
      ? [{ key: 'live', label: 'Post confirmed live', done: deal.postLinks.some((p) => p.status === 'confirmed') || done('live') }]
      : []),
    { key: 'payout_started', label: 'Payout initiated', done: !!deal.payout && deal.payout.status !== 'cancelled' },
    { key: 'payout_done', label: 'Payout completed', done: deal.payout?.status === 'paid' },
  ];
}

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  not_started: 'Not started',
  checkout_created: 'Checkout opened',
  requires_action: 'Needs your action',
  processing: 'Processing',
  succeeded: 'Confirmed by payment partner',
  failed: 'Failed',
  cancelled: 'Cancelled',
  partially_refunded: 'Partially refunded',
  refunded: 'Refunded',
  disputed: 'Disputed',
  payout_pending: 'Payout pending',
  payout_processing: 'Payout processing',
  payout_paid: 'Payout paid',
  payout_failed: 'Payout failed',
  on_hold: 'On hold',
};

export const PAYOUT_STATUS_LABELS = {
  pending: 'Pending',
  processing: 'Processing at payment partner',
  paid: 'Paid',
  failed: 'Failed',
  cancelled: 'Cancelled',
} as const;

export function isFundedOrLater(status: DealDetailDTO['status']): boolean {
  return progressIndex(status) >= progressIndex('payment_funded');
}
