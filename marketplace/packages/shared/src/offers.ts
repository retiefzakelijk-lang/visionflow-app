/**
 * Offer negotiation rules (spec §7.5). Every counter-offer is a new immutable version;
 * exactly one version is active at a time; only the counterparty may accept it.
 */
export const OFFER_VERSION_STATUSES = ['active', 'superseded', 'accepted', 'declined', 'expired', 'withdrawn'] as const;
export type OfferVersionStatus = (typeof OFFER_VERSION_STATUSES)[number];

export type Party = 'business' | 'creator';

export interface OfferVersionLike {
  id: string;
  status: OfferVersionStatus;
  senderRole: Party;
  expiresAt: Date | string;
}

export class OfferRuleError extends Error {
  constructor(
    message: string,
    readonly code: 'NOT_ACTIVE' | 'STALE_VERSION' | 'OWN_OFFER' | 'EXPIRED',
  ) {
    super(message);
  }
}

export function isExpired(v: Pick<OfferVersionLike, 'expiresAt'>, now = new Date()): boolean {
  return new Date(v.expiresAt).getTime() <= now.getTime();
}

/**
 * Validates that `actor` may accept / decline / counter the version identified by `requestedId`
 * given the deal's current active version.
 */
export function assertCanRespond(
  active: OfferVersionLike | null | undefined,
  requestedId: string,
  actor: Party,
  now = new Date(),
): asserts active is OfferVersionLike {
  if (!active) throw new OfferRuleError('There is no active offer on this deal', 'NOT_ACTIVE');
  if (active.id !== requestedId) {
    throw new OfferRuleError('A newer version of this offer exists. Review the latest terms.', 'STALE_VERSION');
  }
  if (active.status !== 'active') throw new OfferRuleError('This offer is no longer active', 'NOT_ACTIVE');
  if (isExpired(active, now)) {
    throw new OfferRuleError('This offer has expired. Return to the conversation to review the latest offer.', 'EXPIRED');
  }
  if (active.senderRole === actor) throw new OfferRuleError('You cannot respond to your own offer', 'OWN_OFFER');
}

export function counterparty(role: Party): Party {
  return role === 'business' ? 'creator' : 'business';
}
