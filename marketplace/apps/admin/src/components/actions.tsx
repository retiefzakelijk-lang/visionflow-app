'use client';
import { useRouter } from 'next/navigation';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import type { AdminPermission } from '@cm/shared';
import { callApi, errorMessage } from '@/lib/client-api';
import { money } from '@/lib/format';
import { ICONS, type IconName } from './icons';
import { Modal } from './modal';
import { useCan } from './staff-context';

type Variant = 'primary' | 'secondary' | 'danger';

const VARIANT: Record<Variant, string> = { primary: 'btn-primary', secondary: 'btn-secondary', danger: 'btn-danger' };

export function useFlash(): [string | null, (m: string) => void] {
  const [msg, setMsg] = useState<string | null>(null);
  return [
    msg,
    (m: string) => {
      setMsg(m);
      window.setTimeout(() => setMsg(null), 6000);
    },
  ];
}

export function Flash({ message }: { message: string | null }) {
  return (
    <span role="status" aria-live="polite" className="text-[12px] font-medium text-success">
      {message && (
        <span className="inline-flex items-center gap-1">
          <CheckCircle2 aria-hidden className="size-3.5" /> {message}
        </span>
      )}
    </span>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div role="alert" className="rounded-[10px] border border-[#efcfcf] bg-danger-bg px-3 py-2 text-[12.5px] text-danger">
      {message}
    </div>
  );
}

/** Button that is shown disabled, with the reason, when the staff member lacks a permission. */
function useGate(permission?: AdminPermission, disabledReason?: string) {
  const can = useCan();
  const missing = permission && !can(permission);
  return missing ? `Requires the "${permission}" permission` : disabledReason;
}

export interface SelectFieldConfig {
  name: string;
  label: string;
  options: { value: string; label: string }[];
  defaultValue?: string;
  hint?: string;
}

export interface ConfirmActionProps {
  label: string;
  icon?: IconName;
  variant?: Variant;
  small?: boolean;
  title: string;
  /** What will happen, in plain language. Always shown in the dialog. */
  consequence: string;
  amount?: number | null;
  amountLabel?: string;
  confirmLabel: string;
  method?: 'POST' | 'PUT';
  path: string;
  body?: Record<string, unknown>;
  reason?: 'required' | 'optional' | 'none';
  reasonLabel?: string;
  reasonField?: string;
  reasonMin?: number;
  reasonHint?: string;
  /** Adds `confirm: true` to the body (required by financial endpoints). */
  sendConfirm?: boolean;
  select?: SelectFieldConfig;
  permission?: AdminPermission;
  disabledReason?: string;
  successMessage: string;
  destructive?: boolean;
}

/** Action button + confirmation dialog with a typed reason, amount and consequence. */
export function ConfirmAction(p: ConfirmActionProps) {
  const router = useRouter();
  const gate = useGate(p.permission, p.disabledReason);
  const [open, setOpen] = useState(false);
  const [reasonText, setReasonText] = useState('');
  const [selectValue, setSelectValue] = useState(p.select?.defaultValue ?? '');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [flash, setFlash] = useFlash();
  const reasonId = useId();
  const selectId = useId();
  const reasonMode = p.reason ?? 'required';
  const min = p.reasonMin ?? 5;
  const reasonField = p.reasonField ?? 'reason';
  const Icon = p.icon ? ICONS[p.icon] : null;
  const reasonOk = reasonMode !== 'required' || reasonText.trim().length >= min;
  const selectOk = !p.select || selectValue !== '';

  const close = () => {
    setOpen(false);
    setError(null);
    setFieldErrors({});
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!reasonOk || !selectOk) return;
    setPending(true);
    setError(null);
    setFieldErrors({});
    const body: Record<string, unknown> = { ...(p.body ?? {}) };
    if (reasonMode !== 'none' && reasonText.trim()) body[reasonField] = reasonText.trim();
    if (p.select) body[p.select.name] = selectValue;
    if (p.sendConfirm) body.confirm = true;
    const r = await callApi(p.method ?? 'POST', p.path, body);
    setPending(false);
    if (!r.ok) {
      setError(errorMessage(r.error));
      setFieldErrors(r.error.fields ?? {});
      return;
    }
    setOpen(false);
    setReasonText('');
    setFlash(p.successMessage);
    router.refresh();
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        className={`btn ${VARIANT[p.variant ?? 'secondary']} ${p.small ? 'btn-sm' : ''}`}
        onClick={() => setOpen(true)}
        disabled={!!gate}
        title={gate}
      >
        {Icon && <Icon aria-hidden className={p.small ? 'size-3.5' : 'size-4'} />}
        {p.label}
      </button>
      {gate && !p.small && <span className="text-[11.5px] text-muted">{gate}</span>}
      <Flash message={flash} />
      <Modal open={open} onClose={close} title={p.title}>
        <form onSubmit={submit} className="space-y-4">
          <div className={`rounded-[12px] border px-3.5 py-3 text-[13px] ${p.destructive || p.variant === 'danger' ? 'border-[#efcfcf] bg-danger-bg/60' : 'border-line bg-cream-50'}`}>
            {p.amount !== undefined && p.amount !== null && (
              <p className="mb-1">
                <span className="text-muted">{p.amountLabel ?? 'Amount'}: </span>
                <span className="text-[18px] font-semibold tabular-nums text-navy-900">{money(p.amount)}</span>
              </p>
            )}
            <p>{p.consequence}</p>
          </div>
          {p.select && (
            <div>
              <label htmlFor={selectId} className="field-label">
                {p.select.label}
              </label>
              <select id={selectId} className="input" value={selectValue} onChange={(e) => setSelectValue(e.target.value)} required aria-invalid={!!fieldErrors[p.select.name]}>
                <option value="">Choose…</option>
                {p.select.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              {p.select.hint && <p className="field-hint">{p.select.hint}</p>}
              {fieldErrors[p.select.name] && <p className="field-error">{fieldErrors[p.select.name]}</p>}
            </div>
          )}
          {reasonMode !== 'none' && (
            <div>
              <label htmlFor={reasonId} className="field-label">
                {p.reasonLabel ?? 'Reason'} {reasonMode === 'optional' && <span className="font-normal text-muted">(optional)</span>}
              </label>
              <textarea
                id={reasonId}
                className="input"
                rows={3}
                autoFocus
                value={reasonText}
                onChange={(e) => setReasonText(e.target.value)}
                required={reasonMode === 'required'}
                minLength={reasonMode === 'required' ? min : undefined}
                maxLength={1000}
                aria-invalid={!!fieldErrors[reasonField]}
                aria-describedby={`${reasonId}-hint`}
              />
              <p id={`${reasonId}-hint`} className="field-hint">
                {p.reasonHint ?? (reasonMode === 'required' ? `Recorded in the audit log. At least ${min} characters.` : 'Recorded in the audit log.')}
              </p>
              {fieldErrors[reasonField] && <p className="field-error">{fieldErrors[reasonField]}</p>}
            </div>
          )}
          <FormError message={error} />
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className="btn btn-secondary" onClick={close}>
              Cancel
            </button>
            <button type="submit" className={`btn ${p.destructive || p.variant === 'danger' ? 'btn-danger-solid' : 'btn-primary'}`} disabled={pending || !reasonOk || !selectOk}>
              {pending && <Loader2 aria-hidden className="size-4 animate-spin" />}
              {p.confirmLabel}
            </button>
          </div>
        </form>
      </Modal>
    </span>
  );
}

/** One-click, non-destructive action (e.g. assign to me, reconcile). */
export function SimpleAction({ label, icon, path, body, method = 'POST', permission, successMessage, variant = 'secondary', small }: { label: string; icon?: IconName; path: string; body?: Record<string, unknown>; method?: 'POST' | 'PUT'; permission?: AdminPermission; successMessage: string; variant?: Variant; small?: boolean }) {
  const router = useRouter();
  const gate = useGate(permission);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useFlash();
  const Icon = icon ? ICONS[icon] : null;
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        className={`btn ${VARIANT[variant]} ${small ? 'btn-sm' : ''}`}
        disabled={pending || !!gate}
        title={gate}
        onClick={async () => {
          setPending(true);
          setError(null);
          const r = await callApi(method, path, body ?? {});
          setPending(false);
          if (!r.ok) return setError(errorMessage(r.error));
          setFlash(successMessage);
          router.refresh();
        }}
      >
        {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : Icon && <Icon aria-hidden className={small ? 'size-3.5' : 'size-4'} />}
        {label}
      </button>
      {error && (
        <span role="alert" className="max-w-xs text-[12px] text-danger">
          {error}
        </span>
      )}
      <Flash message={flash} />
    </span>
  );
}

/** Requests a short-lived signed URL for a private file (access is audited) and opens it. */
export function OpenPrivateFile({ path, label, permission, small = true }: { path: string; label: ReactNode; permission?: AdminPermission; small?: boolean }) {
  const gate = useGate(permission);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const Icon = ICONS.external;
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        className={`btn btn-secondary ${small ? 'btn-sm' : ''}`}
        disabled={pending || !!gate}
        title={gate ?? 'Opens a short-lived link. This access is recorded in the audit log.'}
        onClick={async () => {
          setPending(true);
          setError(null);
          const r = await callApi<{ url: string }>('POST', path, {});
          setPending(false);
          if (!r.ok) return setError(errorMessage(r.error));
          window.open(r.data.url, '_blank', 'noopener,noreferrer');
        }}
      >
        {pending ? <Loader2 aria-hidden className="size-3.5 animate-spin" /> : <Icon aria-hidden className="size-3.5" />}
        {label}
      </button>
      {error && (
        <span role="alert" className="text-[12px] text-danger">
          {error}
        </span>
      )}
    </span>
  );
}
