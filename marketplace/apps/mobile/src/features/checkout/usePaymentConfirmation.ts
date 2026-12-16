import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { DealDetailDTO, PaymentDTO } from '@cm/shared';
import { api } from '@/api';
import { qk } from '@/api/queries';
import { classifyPayment, PAYMENT_POLL_INTERVAL_MS, PAYMENT_POLL_TIMEOUT_MS, type PaymentOutcome } from '@/lib/payment';

export type ConfirmState = { phase: 'idle' } | { phase: 'confirming' } | { phase: 'done'; outcome: Exclude<PaymentOutcome, 'pending'> } | { phase: 'timeout' } | { phase: 'incomplete' };

/**
 * After returning from hosted checkout: POST /v1/payments/:id/return once, then poll the deal
 * until the SERVER reports payment_funded (or the payment failed/cancelled). The redirect itself
 * never marks anything as paid.
 */
export function usePaymentConfirmation(dealId: string) {
  const qc = useQueryClient();
  const [state, setState] = useState<ConfirmState>({ phase: 'idle' });
  const run = useRef(0);

  const stop = useCallback(() => {
    run.current += 1;
  }, []);

  useEffect(() => stop, [stop]);

  const confirm = useCallback(
    async (paymentId: string, opts: { userDismissed?: boolean } = {}) => {
      const my = ++run.current;
      setState({ phase: 'confirming' });
      let payment: PaymentDTO | null = null;
      try {
        payment = await api.post<PaymentDTO>(`/v1/payments/${paymentId}/return`);
      } catch {
        // Keep polling: the deal endpoint is the source of truth.
      }
      const started = Date.now();
      const limit = opts.userDismissed ? 3 * PAYMENT_POLL_INTERVAL_MS : PAYMENT_POLL_TIMEOUT_MS;
      for (;;) {
        if (run.current !== my) return;
        try {
          const deal = await api.get<DealDetailDTO>(`/v1/deals/${dealId}`);
          qc.setQueryData(qk.deal(dealId), deal);
          if (!payment || payment.status === 'checkout_created' || payment.status === 'processing' || payment.status === 'not_started') {
            payment = await api.get<PaymentDTO>(`/v1/payments/${paymentId}`).catch(() => payment);
          }
          const outcome = classifyPayment(deal.status, payment?.status ?? deal.payment?.status);
          if (outcome !== 'pending' && run.current === my) {
            setState({ phase: 'done', outcome });
            void qc.invalidateQueries({ queryKey: qk.dealsRoot });
            void qc.invalidateQueries({ queryKey: qk.checkout(dealId) });
            return;
          }
        } catch {
          // transient error: keep trying until the time limit
        }
        if (Date.now() - started > limit) {
          if (run.current === my) setState(opts.userDismissed ? { phase: 'incomplete' } : { phase: 'timeout' });
          return;
        }
        await new Promise((r) => setTimeout(r, PAYMENT_POLL_INTERVAL_MS));
        payment = null;
      }
    },
    [dealId, qc],
  );

  const reset = useCallback(() => {
    stop();
    setState({ phase: 'idle' });
  }, [stop]);

  return { state, confirm, reset };
}
