'use client';
import { FlaskConical } from 'lucide-react';
import { ConfirmAction } from './actions';
import { useStaff } from './staff-context';

/** Sandbox-only test control: simulates the provider settling or failing a processing payout. */
export function SandboxPayoutControls({ payoutId, amount, status }: { payoutId: string; amount: number; status: string }) {
  const { paymentMode } = useStaff();
  if (paymentMode !== 'sandbox' || status !== 'processing') return null;
  return (
    <div className="mt-3 rounded-[12px] border border-dashed border-[#e3c98f] bg-warning-bg/60 p-3">
      <p className="flex items-center gap-1.5 text-[12px] font-semibold text-warning">
        <FlaskConical aria-hidden className="size-3.5" /> Sandbox test control
      </p>
      <p className="mt-0.5 text-[12px] text-warning">Simulates the test provider&apos;s payout webhook. Not available with a live provider.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <ConfirmAction
          small
          label="Simulate paid"
          icon="check"
          title="Simulate payout paid (sandbox)"
          consequence="The test provider sends a signed payout.paid webhook. The payout is marked paid and the deal completes. No real money moves."
          amount={amount}
          amountLabel="Test payout"
          confirmLabel="Send test webhook"
          path={`/v1/admin/sandbox/payouts/${payoutId}/settle`}
          body={{ outcome: 'paid' }}
          reason="none"
          permission="finance.payout"
          successMessage="Test webhook delivered"
        />
        <ConfirmAction
          small
          label="Simulate failed"
          icon="reject"
          variant="danger"
          title="Simulate payout failure (sandbox)"
          consequence="The test provider sends a signed payout.failed webhook (bank account rejected). The deal returns to payout pending. No real money moves."
          amount={amount}
          amountLabel="Test payout"
          confirmLabel="Send test webhook"
          path={`/v1/admin/sandbox/payouts/${payoutId}/settle`}
          body={{ outcome: 'failed' }}
          reason="none"
          permission="finance.payout"
          successMessage="Test webhook delivered"
        />
      </div>
    </div>
  );
}
