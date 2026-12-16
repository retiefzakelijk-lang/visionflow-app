'use client';
import { useRouter } from 'next/navigation';
import { useId, useMemo, useState, type FormEvent } from 'react';
import { Loader2, Scale, Undo2 } from 'lucide-react';
import {
  DEAL_STATUS_LABELS, DISPUTE_OUTCOMES, RESOLUTION_TARGETS, minorToMajorString, parseMajorToMinor, type DealStatus, type DisputeOutcome,
} from '@cm/shared';
import { callApi, errorMessage } from '@/lib/client-api';
import { money } from '@/lib/format';
import { Flash, FormError, useFlash } from './actions';
import { Modal } from './modal';
import { useCan } from './staff-context';

const FULL_REFUND_STATUSES: DealStatus[] = ['disputed', 'on_hold', 'payment_funded', 'in_progress', 'cancelled'];

function AmountInput({ id, value, onChange, max, error }: { id: string; value: string; onChange: (v: string) => void; max: number; error?: string }) {
  return (
    <div>
      <label htmlFor={id} className="field-label">
        Refund amount (AED)
      </label>
      <div className="flex items-center gap-2">
        <span className="text-[13px] font-semibold text-muted">AED</span>
        <input id={id} className="input max-w-[180px] tabular-nums" inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} placeholder="0.00" aria-invalid={!!error} aria-describedby={`${id}-hint`} />
      </div>
      <p id={`${id}-hint`} className="field-hint">
        Up to {money(max)} can still be refunded.
      </p>
      {error && <p className="field-error">{error}</p>}
    </div>
  );
}

/** Full or partial refund through the payment provider. POST /v1/admin/payments/:id/refund */
export function RefundForm({ paymentId, charged, refunded, paymentStatus, dealStatus, dealReference }: { paymentId: string; charged: number; refunded: number; paymentStatus: string; dealStatus: DealStatus; dealReference: string }) {
  const router = useRouter();
  const can = useCan();
  const ids = { amount: useId(), reason: useId() };
  const refundable = Math.max(0, charged - refunded);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<'full' | 'partial'>('partial');
  const [amountText, setAmountText] = useState('');
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [flash, setFlash] = useFlash();

  const fullAllowed = FULL_REFUND_STATUSES.includes(dealStatus);
  const amount = kind === 'full' ? refundable : parseMajorToMinor(amountText);
  const amountError = kind === 'partial' && amountText && (amount === null || amount <= 0) ? 'Enter an amount like 150 or 150.50' : amount !== null && amount > refundable ? 'More than the refundable balance' : undefined;
  const refundableStatus = paymentStatus === 'succeeded' || paymentStatus === 'partially_refunded';
  const gate = !can('finance.refund') ? 'Requires the "finance.refund" permission' : !refundableStatus ? 'Only confirmed payments can be refunded' : refundable <= 0 ? 'Nothing left to refund' : undefined;
  const valid = !!amount && amount > 0 && !amountError && reason.trim().length >= 5 && (kind === 'partial' || fullAllowed);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid || !amount) return;
    setPending(true);
    setError(null);
    setFields({});
    const r = await callApi('POST', `/v1/admin/payments/${paymentId}/refund`, { amount, reason: reason.trim(), confirm: true });
    setPending(false);
    if (!r.ok) {
      setError(errorMessage(r.error));
      setFields(r.error.fields ?? {});
      return;
    }
    setOpen(false);
    setReason('');
    setAmountText('');
    setFlash(`Refund of ${money(amount)} requested`);
    router.refresh();
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button type="button" className="btn btn-danger" onClick={() => setOpen(true)} disabled={!!gate} title={gate}>
        <Undo2 aria-hidden className="size-4" /> Refund
      </button>
      {gate && <span className="text-[11.5px] text-muted">{gate}</span>}
      <Flash message={flash} />
      <Modal open={open} onClose={() => setOpen(false)} title={`Refund payment for ${dealReference}`}>
        <form onSubmit={submit} className="space-y-4">
          <fieldset>
            <legend className="field-label">Refund type</legend>
            <div className="mt-1 flex gap-4 text-[13px]">
              <label className="inline-flex items-center gap-2">
                <input type="radio" name="kind" checked={kind === 'partial'} onChange={() => setKind('partial')} /> Partial
              </label>
              <label className={`inline-flex items-center gap-2 ${fullAllowed ? '' : 'text-muted'}`}>
                <input type="radio" name="kind" checked={kind === 'full'} onChange={() => setKind('full')} disabled={!fullAllowed} /> Full remaining balance
              </label>
            </div>
            {!fullAllowed && <p className="field-hint">A full refund needs the deal on hold or in a dispute first (current status: {DEAL_STATUS_LABELS[dealStatus]}).</p>}
          </fieldset>
          {kind === 'partial' && <AmountInput id={ids.amount} value={amountText} onChange={setAmountText} max={refundable} error={amountError ?? fields.amount} />}
          <div className="rounded-[12px] border border-[#efcfcf] bg-danger-bg/60 px-3.5 py-3 text-[13px]">
            <p>
              <span className="text-muted">Refund to the business: </span>
              <span className="text-[18px] font-semibold tabular-nums text-navy-900">{amount && !amountError ? money(amount) : '—'}</span>
            </p>
            <p className="mt-1">
              The refund is sent to the payment provider and cannot be undone. Charged {money(charged)}, already refunded {money(refunded)}.
              {kind === 'full' && ' A full refund moves the deal to Refunded once the provider confirms.'}
            </p>
          </div>
          <div>
            <label htmlFor={ids.reason} className="field-label">
              Reason
            </label>
            <textarea id={ids.reason} className="input" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} minLength={5} maxLength={1000} required aria-invalid={!!fields.reason} />
            <p className="field-hint">Recorded in the audit log and on the refund. At least 5 characters.</p>
            {fields.reason && <p className="field-error">{fields.reason}</p>}
          </div>
          <FormError message={error} />
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-danger-solid" disabled={!valid || pending}>
              {pending && <Loader2 aria-hidden className="size-4 animate-spin" />}
              Refund {amount && !amountError ? money(amount) : ''}
            </button>
          </div>
        </form>
      </Modal>
    </span>
  );
}

export const OUTCOME_LABELS: Record<DisputeOutcome, string> = {
  creator_completes_work: 'Creator completes the work',
  business_accepts_content: 'Business accepts the content',
  revision_agreed: 'Revision agreed',
  partial_refund: 'Partial refund to the business',
  full_refund: 'Full refund to the business',
  payout_to_creator: 'Payout to the creator',
  escalated: 'Escalate (legal or support)',
};

const SUGGESTED_TARGET: Partial<Record<DisputeOutcome, DealStatus>> = {
  creator_completes_work: 'in_progress',
  business_accepts_content: 'content_approved',
  revision_agreed: 'changes_requested',
  payout_to_creator: 'payout_pending',
  partial_refund: 'in_progress',
};

/** Human decision on a dispute. POST /v1/admin/disputes/:id/resolve */
export function DisputeResolveForm({ disputeId, dealReference, statusBefore, payment }: { disputeId: string; dealReference: string; statusBefore: DealStatus | null; payment: { amount: number; refundedAmount: number; status: string } | null }) {
  const router = useRouter();
  const can = useCan();
  const ids = { outcome: useId(), target: useId(), amount: useId(), resolution: useId() };
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<DisputeOutcome | ''>('');
  const [target, setTarget] = useState<string>('');
  const [amountText, setAmountText] = useState('');
  const [resolution, setResolution] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [flash, setFlash] = useFlash();

  const refundable = payment ? Math.max(0, payment.amount - payment.refundedAmount) : 0;
  const paymentRefundable = !!payment && ['succeeded', 'partially_refunded'].includes(payment.status) && refundable > 0;
  const isRefund = outcome === 'full_refund' || outcome === 'partial_refund';
  const refundAmount = outcome === 'full_refund' ? (payment?.amount ?? 0) : outcome === 'partial_refund' ? parseMajorToMinor(amountText) : null;
  const amountError = outcome === 'partial_refund' && amountText && (!refundAmount || refundAmount <= 0) ? 'Enter an amount like 150 or 150.50' : refundAmount && refundAmount > refundable ? 'More than the refundable balance' : undefined;
  const targetRequired = outcome !== '' && outcome !== 'full_refund' && outcome !== 'escalated';
  const gate = !can('disputes.manage') ? 'Requires the "disputes.manage" permission' : undefined;
  const refundGate = isRefund && !can('finance.refund') ? 'Refund outcomes require the "finance.refund" permission' : isRefund && !paymentRefundable ? 'There is no confirmed payment left to refund' : undefined;
  const valid = outcome !== '' && resolution.trim().length >= 10 && (!targetRequired || target !== '') && !refundGate && (outcome !== 'partial_refund' || (!!refundAmount && !amountError));

  const consequence = useMemo(() => {
    if (!outcome) return 'Choose an outcome to see what will happen.';
    if (outcome === 'escalated') return 'The dispute stays open and under review, and the payout stays frozen. Your note is recorded in the audit log.';
    const parts: string[] = [];
    if (isRefund && refundAmount) parts.push(`${money(refundAmount)} is refunded to the business through the payment provider. This cannot be undone.`);
    if (target) parts.push(`The deal moves to "${DEAL_STATUS_LABELS[target as DealStatus]}".`);
    else if (outcome === 'full_refund') parts.push('The deal moves to Refunded once the provider confirms the refund.');
    if (outcome === 'payout_to_creator') parts.push('No money moves yet: initiate the payout from the deal once the dispute is resolved.');
    parts.push('The dispute is closed and both parties are notified.');
    return parts.join(' ');
  }, [outcome, isRefund, refundAmount, target]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid || !outcome) return;
    setPending(true);
    setError(null);
    setFields({});
    const body: Record<string, unknown> = { outcome, resolution: resolution.trim(), confirm: true };
    if (target && outcome !== 'escalated') body.targetStatus = target;
    if (outcome === 'partial_refund' && refundAmount) body.refundAmount = refundAmount;
    const r = await callApi('POST', `/v1/admin/disputes/${disputeId}/resolve`, body);
    setPending(false);
    if (!r.ok) {
      setError(errorMessage(r.error));
      setFields(r.error.fields ?? {});
      return;
    }
    setOpen(false);
    setFlash('Dispute resolved');
    router.refresh();
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button type="button" className="btn btn-primary" onClick={() => setOpen(true)} disabled={!!gate} title={gate}>
        <Scale aria-hidden className="size-4" /> Resolve dispute
      </button>
      {gate && <span className="text-[11.5px] text-muted">{gate}</span>}
      <Flash message={flash} />
      <Modal open={open} onClose={() => setOpen(false)} title={`Resolve dispute on ${dealReference}`} wide>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor={ids.outcome} className="field-label">
                Outcome
              </label>
              <select
                id={ids.outcome}
                className="input"
                value={outcome}
                onChange={(e) => {
                  const o = e.target.value as DisputeOutcome | '';
                  setOutcome(o);
                  setTarget(o && SUGGESTED_TARGET[o] ? SUGGESTED_TARGET[o]! : '');
                }}
                required
                aria-invalid={!!fields.outcome}
              >
                <option value="">Choose…</option>
                {DISPUTE_OUTCOMES.map((o) => (
                  <option key={o} value={o}>
                    {OUTCOME_LABELS[o]}
                  </option>
                ))}
              </select>
              {refundGate && <p className="field-error">{refundGate}</p>}
            </div>
            <div>
              <label htmlFor={ids.target} className="field-label">
                Deal continues from {!targetRequired && <span className="font-normal text-muted">(optional)</span>}
              </label>
              <select id={ids.target} className="input" value={target} onChange={(e) => setTarget(e.target.value)} required={targetRequired} aria-invalid={!!fields.targetStatus}>
                <option value="">{outcome === 'full_refund' ? 'Leave for the refund to settle' : 'Choose…'}</option>
                {RESOLUTION_TARGETS.map((s) => (
                  <option key={s} value={s}>
                    {DEAL_STATUS_LABELS[s]}
                    {s === statusBefore ? ' (status before dispute)' : ''}
                  </option>
                ))}
              </select>
              {fields.targetStatus && <p className="field-error">{fields.targetStatus}</p>}
            </div>
          </div>
          {outcome === 'partial_refund' && <AmountInput id={ids.amount} value={amountText} onChange={setAmountText} max={refundable} error={amountError ?? fields.refundAmount} />}
          {outcome === 'full_refund' && payment && (
            <p className="text-[13px]">
              Full refund of <strong className="tabular-nums">{money(payment.amount)}</strong> ({minorToMajorString(payment.amount)} AED charged).
            </p>
          )}
          <div className={`rounded-[12px] border px-3.5 py-3 text-[13px] ${isRefund ? 'border-[#efcfcf] bg-danger-bg/60' : 'border-line bg-cream-50'}`}>
            {isRefund && refundAmount && !amountError ? (
              <p className="mb-1">
                <span className="text-muted">Refund: </span>
                <span className="text-[18px] font-semibold tabular-nums text-navy-900">{money(refundAmount)}</span>
              </p>
            ) : null}
            <p>{consequence}</p>
          </div>
          <div>
            <label htmlFor={ids.resolution} className="field-label">
              Resolution
            </label>
            <textarea id={ids.resolution} className="input" rows={4} value={resolution} onChange={(e) => setResolution(e.target.value)} minLength={10} maxLength={2000} required aria-invalid={!!fields.resolution} />
            <p className="field-hint">Explain the decision. Both parties see this summary; it is also stored in the audit log. At least 10 characters.</p>
            {fields.resolution && <p className="field-error">{fields.resolution}</p>}
          </div>
          <FormError message={error} />
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="submit" className={`btn ${isRefund ? 'btn-danger-solid' : 'btn-primary'}`} disabled={!valid || pending}>
              {pending && <Loader2 aria-hidden className="size-4 animate-spin" />}
              Resolve dispute
            </button>
          </div>
        </form>
      </Modal>
    </span>
  );
}
