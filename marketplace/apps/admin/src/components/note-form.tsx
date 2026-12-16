'use client';
import { useRouter } from 'next/navigation';
import { useId, useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { callApi, errorMessage } from '@/lib/client-api';
import { Flash, FormError, useFlash } from './actions';
import { useCan } from './staff-context';

/** Internal staff note (never shown to users). POST /v1/admin/notes */
export function NoteForm({ subjectType, subjectId }: { subjectType: 'user' | 'deal' | 'dispute' | 'ticket'; subjectId: string }) {
  const router = useRouter();
  const can = useCan();
  const id = useId();
  const [body, setBody] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useFlash();
  if (!can('users.review')) return <p className="text-[12px] text-muted">Adding notes requires the &quot;users.review&quot; permission.</p>;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (body.trim().length < 2) return;
    setPending(true);
    setError(null);
    const r = await callApi('POST', '/v1/admin/notes', { subjectType, subjectId, body: body.trim() });
    setPending(false);
    if (!r.ok) return setError(errorMessage(r.error));
    setBody('');
    setFlash('Note added');
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <label htmlFor={id} className="field-label">
        Add internal note
      </label>
      <textarea id={id} className="input" rows={2} value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} placeholder="Visible to staff only" />
      <FormError message={error} />
      <div className="flex items-center justify-between gap-2">
        <Flash message={flash} />
        <button type="submit" className="btn btn-secondary btn-sm" disabled={pending || body.trim().length < 2}>
          {pending && <Loader2 aria-hidden className="size-3.5 animate-spin" />}
          Save note
        </button>
      </div>
    </form>
  );
}
