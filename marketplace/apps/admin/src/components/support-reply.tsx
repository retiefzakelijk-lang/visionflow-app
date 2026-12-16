'use client';
import { useRouter } from 'next/navigation';
import { useId, useState, type FormEvent } from 'react';
import { Loader2, Send } from 'lucide-react';
import { callApi, errorMessage } from '@/lib/client-api';
import { humanize } from '@/lib/format';
import { Flash, FormError, useFlash } from './actions';
import { useCan } from './staff-context';

const STATUSES = ['open', 'pending_user', 'escalated', 'closed'] as const;

export function SupportReplyForm({ ticketId, status }: { ticketId: string; status: string }) {
  const router = useRouter();
  const can = useCan();
  const ids = { body: useId(), status: useId(), internal: useId() };
  const [body, setBody] = useState('');
  const [internal, setInternal] = useState(false);
  const [nextStatus, setNextStatus] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [flash, setFlash] = useFlash();
  if (!can('support.manage')) return <p className="text-[13px] text-muted">Replying requires the &quot;support.manage&quot; permission.</p>;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setPending(true);
    setError(null);
    setFields({});
    const r = await callApi('POST', `/v1/admin/support/tickets/${ticketId}/reply`, { body: body.trim(), internal, ...(nextStatus ? { status: nextStatus } : {}) });
    setPending(false);
    if (!r.ok) {
      setError(errorMessage(r.error));
      setFields(r.error.fields ?? {});
      return;
    }
    setBody('');
    setNextStatus('');
    setFlash(internal ? 'Internal note added' : 'Reply sent');
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div>
        <label htmlFor={ids.body} className="field-label">
          {internal ? 'Internal note (staff only)' : 'Reply to the requester'}
        </label>
        <textarea id={ids.body} className="input" rows={4} value={body} onChange={(e) => setBody(e.target.value)} maxLength={4000} required aria-invalid={!!fields.body} />
        {fields.body && <p className="field-error">{fields.body}</p>}
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <label htmlFor={ids.internal} className="inline-flex items-center gap-2 text-[13px]">
          <input id={ids.internal} type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} />
          Internal note — not sent to the requester
        </label>
        <div className="w-56">
          <label htmlFor={ids.status} className="field-label">
            Set status
          </label>
          <select id={ids.status} className="input" value={nextStatus} onChange={(e) => setNextStatus(e.target.value)}>
            <option value="">{internal ? `Keep (${humanize(status)})` : 'Waiting on requester (default)'}</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {humanize(s)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <FormError message={error} />
      <div className="flex items-center justify-between gap-3">
        <Flash message={flash} />
        <button type="submit" className="btn btn-primary" disabled={pending || !body.trim()}>
          {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Send aria-hidden className="size-4" />}
          {internal ? 'Add note' : 'Send reply'}
        </button>
      </div>
    </form>
  );
}
