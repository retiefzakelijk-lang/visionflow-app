'use client';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { Loader2, Lock, Plus, Save } from 'lucide-react';
import type { AdminPermission } from '@cm/shared';
import type { CategoryRow, HelpArticleRow, PromotionRow, ReviewWorkflowSettings, SettingsResponse, TemplateRow } from '@/lib/admin-types';
import { humanize, isoToLocalInput } from '@/lib/format';
import { Flash, FormError } from './actions';
import { Modal } from './modal';
import { useCan } from './staff-context';
import { useSave } from './use-save';

function SaveBar({ pending, flash, error, label = 'Save', permission = 'settings.manage', disabled }: { pending: boolean; flash: string | null; error: string | null; label?: string; permission?: AdminPermission; disabled?: boolean }) {
  const can = useCan();
  const allowed = can(permission);
  return (
    <div className="space-y-2">
      <FormError message={error} />
      <div className="flex items-center justify-end gap-3">
        {!allowed && <span className="me-auto text-[12px] text-muted">Requires the &quot;{permission}&quot; permission</span>}
        <Flash message={flash} />
        <button type="submit" className="btn btn-primary btn-sm" disabled={!allowed || pending || disabled}>
          {pending ? <Loader2 aria-hidden className="size-3.5 animate-spin" /> : <Save aria-hidden className="size-3.5" />}
          {label}
        </button>
      </div>
    </div>
  );
}

function F({ id, label, hint, error, children }: { id: string; label: string; hint?: ReactNode; error?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      {children}
      {hint && !error && <p className="field-hint">{hint}</p>}
      {error && <p className="field-error">{error}</p>}
    </div>
  );
}

// ---------------- Review workflow ----------------
export function ReviewWorkflowForm({ current }: { current: ReviewWorkflowSettings }) {
  const id = useId();
  const { pending, error, fields, flash, save } = useSave();
  const [windowHours, setWindowHours] = useState(String(current.businessReviewWindowHours));
  const [reminders, setReminders] = useState(current.reminderHours.join(', '));
  const [offerExpiry, setOfferExpiry] = useState(String(current.offerExpiryHours));
  const [preReview, setPreReview] = useState(current.platformPreReviewRequired);
  const [local, setLocal] = useState<Record<string, string>>({});

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const w = Number(windowHours);
    const o = Number(offerExpiry);
    const r = reminders.split(',').map((x) => x.trim()).filter(Boolean).map(Number);
    if (!Number.isInteger(w) || w < 1 || w > 720) errs.businessReviewWindowHours = 'Whole hours between 1 and 720';
    if (!Number.isInteger(o) || o < 1 || o > 720) errs.offerExpiryHours = 'Whole hours between 1 and 720';
    if (r.length > 5 || r.some((x) => !Number.isInteger(x) || x < 1)) errs.reminderHours = 'Up to 5 whole numbers of hours, separated by commas';
    setLocal(errs);
    if (Object.keys(errs).length) return;
    await save('PUT', '/v1/admin/settings/review-workflow', { businessReviewWindowHours: w, reminderHours: r, offerExpiryHours: o, platformPreReviewRequired: preReview, autoApproveEnabled: false }, 'Review workflow saved');
  }
  const errs = { ...local, ...fields };
  return (
    <form onSubmit={submit} className="card max-w-2xl space-y-4 p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <F id={`${id}-w`} label="Business review window (hours)" error={errs.businessReviewWindowHours} hint="Time a business has to review submitted content">
          <input id={`${id}-w`} className="input" inputMode="numeric" value={windowHours} onChange={(e) => setWindowHours(e.target.value)} aria-invalid={!!errs.businessReviewWindowHours} />
        </F>
        <F id={`${id}-o`} label="Offer expiry (hours)" error={errs.offerExpiryHours} hint="Unanswered offers expire after this">
          <input id={`${id}-o`} className="input" inputMode="numeric" value={offerExpiry} onChange={(e) => setOfferExpiry(e.target.value)} aria-invalid={!!errs.offerExpiryHours} />
        </F>
        <F id={`${id}-r`} label="Reminders (hours after submission)" error={errs.reminderHours} hint="Comma separated, e.g. 24, 48">
          <input id={`${id}-r`} className="input" value={reminders} onChange={(e) => setReminders(e.target.value)} aria-invalid={!!errs.reminderHours} />
        </F>
      </div>
      <label className="flex items-start gap-2 text-[13px]">
        <input type="checkbox" className="mt-0.5" checked={preReview} onChange={(e) => setPreReview(e.target.checked)} />
        <span>
          <span className="font-semibold">Platform pre-review</span>
          <span className="block text-[12px] text-muted">Our team checks content before the business sees it (uses the Content review queue).</span>
        </span>
      </label>
      <div className="flex items-start gap-2 rounded-[12px] border border-line bg-cream-50 p-3 text-[13px]">
        <Lock aria-hidden className="mt-0.5 size-4 text-muted" />
        <span>
          <span className="font-semibold">Automatic approval: off</span>
          <span className="block text-[12px] text-muted">Stays disabled until the payment provider and legal terms support releasing money without a business decision.</span>
        </span>
      </div>
      <SaveBar pending={pending} flash={flash} error={error} />
    </form>
  );
}

// ---------------- Feature flags ----------------
export function FeatureFlagToggle({ flag }: { flag: { key: string; enabled: boolean; description: string | null } }) {
  const can = useCan();
  const { pending, error, flash, save } = useSave();
  const locked = flag.key === 'arabic_ui' && !flag.enabled;
  const allowed = can('settings.manage');
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <p className="font-mono text-[12.5px] font-semibold text-navy-900">{flag.key}</p>
        <p className="text-[12.5px] text-muted">{flag.description ?? '—'}</p>
        {locked && <p className="text-[12px] text-warning">Locked until every screen, message and notification is translated and tested.</p>}
        {error && <p role="alert" className="text-[12px] text-danger">{error}</p>}
      </div>
      <div className="flex items-center gap-3">
        <Flash message={flash} />
        <button
          type="button"
          role="switch"
          aria-checked={flag.enabled}
          aria-label={`${flag.key}: ${flag.enabled ? 'on' : 'off'}`}
          disabled={!allowed || pending || locked}
          title={!allowed ? 'Requires the "settings.manage" permission' : undefined}
          onClick={() => save('PUT', `/v1/admin/feature-flags/${flag.key}`, { enabled: !flag.enabled }, flag.enabled ? 'Turned off' : 'Turned on')}
          className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${flag.enabled ? 'bg-success' : 'bg-line-strong'}`}
        >
          <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-[inset-inline-start] ${flag.enabled ? 'start-[22px]' : 'start-0.5'}`} />
        </button>
      </div>
    </div>
  );
}

// ---------------- Promotions ----------------
type PromoDraft = { name: string; side: 'business' | 'creator'; maxParticipants: string; maxDealsPerParticipant: string; startsAt: string; endsAt: string; active: boolean };

export function PromotionEditor({ promotion }: { promotion?: PromotionRow }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const { pending, error, fields, flash, save } = useSave();
  const initial: PromoDraft = promotion
    ? {
        name: promotion.name,
        side: promotion.side,
        maxParticipants: String(promotion.max_participants),
        maxDealsPerParticipant: String(promotion.max_deals_per_participant),
        startsAt: isoToLocalInput(promotion.starts_at),
        endsAt: isoToLocalInput(promotion.ends_at),
        active: promotion.active,
      }
    : { name: '', side: 'business', maxParticipants: '100', maxDealsPerParticipant: '1', startsAt: '', endsAt: '', active: false };
  const [d, setD] = useState<PromoDraft>(initial);
  const [local, setLocal] = useState<Record<string, string>>({});
  const set = <K extends keyof PromoDraft>(k: K, v: PromoDraft[K]) => setD((x) => ({ ...x, [k]: v }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (d.name.trim().length < 3) errs.name = 'At least 3 characters';
    const mp = Number(d.maxParticipants);
    const md = Number(d.maxDealsPerParticipant);
    if (!Number.isInteger(mp) || mp < 1) errs.maxParticipants = 'A whole number above 0';
    if (!Number.isInteger(md) || md < 1 || md > 100) errs.maxDealsPerParticipant = 'Between 1 and 100';
    const s = d.startsAt ? new Date(d.startsAt) : null;
    const en = d.endsAt ? new Date(d.endsAt) : null;
    if (!s || Number.isNaN(s.getTime())) errs.startsAt = 'Choose a start';
    if (!en || Number.isNaN(en.getTime())) errs.endsAt = 'Choose an end';
    else if (s && en <= s) errs.endsAt = 'End must be after start';
    setLocal(errs);
    if (Object.keys(errs).length) return;
    const body = { name: d.name.trim(), side: d.side, maxParticipants: mp, maxDealsPerParticipant: md, startsAt: s!.toISOString(), endsAt: en!.toISOString(), active: d.active };
    const ok = promotion ? await save('PUT', `/v1/admin/promotions/${promotion.id}`, body, 'Promotion saved') : await save('POST', '/v1/admin/promotions', body, 'Promotion created');
    if (ok) {
      setOpen(false);
      if (!promotion) setD(initial);
    }
  }
  const errs = { ...local, ...fields };
  return (
    <>
      <span className="inline-flex items-center gap-2">
        <Flash message={flash} />
        <button type="button" className={`btn ${promotion ? 'btn-secondary btn-sm' : 'btn-primary'}`} onClick={() => setOpen(true)}>
          {promotion ? 'Edit' : (<><Plus aria-hidden className="size-4" /> New promotion</>)}
        </button>
      </span>
      <Modal open={open} onClose={() => setOpen(false)} title={promotion ? `Edit ${promotion.name}` : 'New promotion'}>
        <form onSubmit={submit} className="space-y-4">
          <F id={`${id}-n`} label="Name" error={errs.name}>
            <input id={`${id}-n`} className="input" value={d.name} onChange={(e) => set('name', e.target.value)} maxLength={100} aria-invalid={!!errs.name} />
          </F>
          <div className="grid gap-4 sm:grid-cols-3">
            <F id={`${id}-s`} label="Applies to">
              <select id={`${id}-s`} className="input" value={d.side} onChange={(e) => set('side', e.target.value as PromoDraft['side'])}>
                <option value="business">Businesses</option>
                <option value="creator">Creators</option>
              </select>
            </F>
            <F id={`${id}-mp`} label="Max participants" error={errs.maxParticipants}>
              <input id={`${id}-mp`} className="input" inputMode="numeric" value={d.maxParticipants} onChange={(e) => set('maxParticipants', e.target.value)} aria-invalid={!!errs.maxParticipants} />
            </F>
            <F id={`${id}-md`} label="Fee-free deals each" error={errs.maxDealsPerParticipant}>
              <input id={`${id}-md`} className="input" inputMode="numeric" value={d.maxDealsPerParticipant} onChange={(e) => set('maxDealsPerParticipant', e.target.value)} aria-invalid={!!errs.maxDealsPerParticipant} />
            </F>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <F id={`${id}-st`} label="Starts" error={errs.startsAt} hint="Your local time">
              <input id={`${id}-st`} type="datetime-local" className="input" value={d.startsAt} onChange={(e) => set('startsAt', e.target.value)} aria-invalid={!!errs.startsAt} />
            </F>
            <F id={`${id}-en`} label="Ends" error={errs.endsAt} hint="Your local time">
              <input id={`${id}-en`} type="datetime-local" className="input" value={d.endsAt} onChange={(e) => set('endsAt', e.target.value)} aria-invalid={!!errs.endsAt} />
            </F>
          </div>
          <label className="inline-flex items-center gap-2 text-[13px]">
            <input type="checkbox" checked={d.active} onChange={(e) => set('active', e.target.checked)} /> Active (eligible accounts are enrolled on approval)
          </label>
          <SaveBar pending={pending} flash={null} error={error} label={promotion ? 'Save promotion' : 'Create promotion'} />
        </form>
      </Modal>
    </>
  );
}

// ---------------- Categories ----------------
export function CategoryRowForm({ category }: { category?: CategoryRow }) {
  const id = useId();
  const { pending, error, flash, save } = useSave();
  const [slug, setSlug] = useState(category?.slug ?? '');
  const [name, setName] = useState(category?.name ?? '');
  const [position, setPosition] = useState(String(category?.position ?? 0));
  const [active, setActive] = useState(category?.active ?? true);
  const slugOk = /^[a-z0-9-]{1,60}$/.test(slug);
  const valid = slugOk && name.trim().length >= 2 && Number.isInteger(Number(position)) && Number(position) >= 0;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid) return;
    const ok = await save('PUT', `/v1/admin/categories/${slug}`, { name: name.trim(), position: Number(position), active }, category ? 'Saved' : 'Category added');
    if (ok && !category) {
      setSlug('');
      setName('');
    }
  }
  return (
    <form onSubmit={submit} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_80px_auto_auto] items-end gap-3 px-4 py-2.5">
      <div>
        <label htmlFor={`${id}-slug`} className={category ? 'sr-only' : 'field-label'}>Slug</label>
        {category ? (
          <span className="font-mono text-[12.5px]">{category.slug}</span>
        ) : (
          <input id={`${id}-slug`} className="input" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} placeholder="e.g. pets" aria-invalid={!!slug && !slugOk} />
        )}
      </div>
      <div>
        <label htmlFor={`${id}-name`} className={category ? 'sr-only' : 'field-label'}>Name</label>
        <input id={`${id}-name`} className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
      </div>
      <div>
        <label htmlFor={`${id}-pos`} className={category ? 'sr-only' : 'field-label'}>Position</label>
        <input id={`${id}-pos`} className="input" inputMode="numeric" value={position} onChange={(e) => setPosition(e.target.value)} />
      </div>
      <label className="inline-flex h-9 items-center gap-1.5 text-[13px]">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Active
      </label>
      <div className="flex items-center gap-2">
        <Flash message={flash} />
        <button type="submit" className="btn btn-secondary btn-sm" disabled={pending || !valid}>
          {pending && <Loader2 aria-hidden className="size-3.5 animate-spin" />}
          {category ? 'Save' : 'Add'}
        </button>
      </div>
      {error && <p role="alert" className="col-span-full text-[12px] text-danger">{error}</p>}
    </form>
  );
}

// ---------------- Notification templates ----------------
export function TemplateForm({ template }: { template: TemplateRow }) {
  const id = useId();
  const { pending, error, fields, flash, save } = useSave();
  const [title, setTitle] = useState(template.title);
  const [body, setBody] = useState(template.body);
  const placeholders = Array.from(new Set((template.body + template.title).match(/\{\{\w+\}\}/g) ?? []));
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save('PUT', `/v1/admin/notification-templates/${template.type}`, { title: title.trim(), body: body.trim() }, 'Template saved');
      }}
      className="space-y-3"
    >
      <F id={`${id}-t`} label="Title" error={fields.title}>
        <input id={`${id}-t`} className="input" value={title} onChange={(e) => setTitle(e.target.value)} minLength={2} maxLength={80} required />
      </F>
      <F id={`${id}-b`} label="Body" error={fields.body} hint={placeholders.length ? `Placeholders: ${placeholders.join(' ')}` : `${body.length}/300`}>
        <textarea id={`${id}-b`} className="input" rows={2} value={body} onChange={(e) => setBody(e.target.value)} minLength={2} maxLength={300} required />
      </F>
      <SaveBar pending={pending} flash={flash} error={error} disabled={title === template.title && body === template.body} />
    </form>
  );
}

// ---------------- Help articles ----------------
const HELP_CATEGORIES: HelpArticleRow['category'][] = ['account', 'creator_profiles', 'offers', 'payments', 'content', 'payouts', 'disputes'];

export function HelpArticleForm({ article }: { article?: HelpArticleRow }) {
  const id = useId();
  const { pending, error, fields, flash, save } = useSave();
  const [slug, setSlug] = useState(article?.slug ?? '');
  const [category, setCategory] = useState<HelpArticleRow['category']>(article?.category ?? 'account');
  const [title, setTitle] = useState(article?.title ?? '');
  const [body, setBody] = useState(article?.body ?? '');
  const [published, setPublished] = useState(article?.published ?? false);
  const slugOk = /^[a-z0-9-]{1,80}$/.test(slug);
  const valid = slugOk && title.trim().length >= 4 && body.trim().length >= 20;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!valid) return;
        const ok = await save('PUT', '/v1/admin/help-articles', { slug, category, title: title.trim(), body: body.trim(), published }, article ? 'Article saved' : 'Article created');
        if (ok && !article) {
          setSlug('');
          setTitle('');
          setBody('');
        }
      }}
      className="space-y-3"
    >
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <F id={`${id}-s`} label="Slug" error={fields.slug ?? (slug && !slugOk ? 'Lowercase letters, numbers and hyphens' : undefined)}>
          <input id={`${id}-s`} className="input font-mono" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} readOnly={!!article} aria-readonly={!!article} />
        </F>
        <F id={`${id}-c`} label="Category">
          <select id={`${id}-c`} className="input" value={category} onChange={(e) => setCategory(e.target.value as HelpArticleRow['category'])}>
            {HELP_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {humanize(c)}
              </option>
            ))}
          </select>
        </F>
        <label className="inline-flex items-center gap-2 self-end pb-2 text-[13px]">
          <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} /> Published
        </label>
      </div>
      <F id={`${id}-t`} label="Title" error={fields.title}>
        <input id={`${id}-t`} className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} />
      </F>
      <F id={`${id}-b`} label="Article" error={fields.body} hint={`${body.length}/8000 · at least 20 characters`}>
        <textarea id={`${id}-b`} className="input" rows={6} value={body} onChange={(e) => setBody(e.target.value)} maxLength={8000} />
      </F>
      <SaveBar pending={pending} flash={flash} error={error} permission="support.manage" label={article ? 'Save article' : 'Create article'} disabled={!valid} />
    </form>
  );
}

// ---------------- Compliance ----------------
export function ComplianceForm({ current }: { current: SettingsResponse['compliance'] }) {
  const { pending, error, flash, save } = useSave();
  const [v, setV] = useState(current);
  const items: { key: Exclude<keyof typeof current, 'minimumCreatorAge' | 'idDocumentRetentionDays' | 'outboundMessageRetentionDays'>; label: string; hint: string }[] = [
    { key: 'requireBusinessVerificationToPay', label: 'Businesses must have a verified trade licence before paying', hint: 'Checkout is refused until staff verify the licence, and again when it expires.' },
    { key: 'requireCreatorIdentityForPayout', label: 'Creators must have a verified identity before a payout', hint: 'Applies to staff payouts and creator cash out.' },
    { key: 'requirePermitForActivation', label: 'Require a verified permit before a creator profile goes live', hint: 'Approval is refused until the permit is verified.' },
    { key: 'showPermitStatusPublicly', label: 'Show permit status on public creator profiles', hint: 'Only verified permits are ever shown as verified.' },
    { key: 'requirePhoneVerification', label: 'Users must verify a mobile number (text message or WhatsApp) before sending offers', hint: 'Off at launch: email verification only. Turn on after an SMS or WhatsApp provider is connected, otherwise nobody receives a code.' },
    { key: 'requireLicenceBeforeOffers', label: 'Businesses must upload their trade licence before sending offers', hint: 'Payment still needs the licence to be verified.' },
    { key: 'autoApproveLicenceFromFile', label: 'Approve a business when its licence file matches', hint: 'The file is read and compared with what the business typed. The licence is not checked at the licensing authority, so spot check approved businesses.' },
    { key: 'requireCreatorPhoto', label: 'Creators must add a profile photo', hint: 'Needed before a creator can save a profile or submit it for review.' },
    { key: 'requireBusinessReviewBeforeOffers', label: 'Businesses must be approved before sending offers', hint: 'New businesses wait in the review queue first.' },
  ];
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save('PUT', '/v1/admin/settings/compliance', v, 'Compliance settings saved');
      }}
      className="space-y-4"
    >
      {items.map((i) => (
        <label key={i.key} className="flex items-start gap-2.5 text-[13px]">
          <input type="checkbox" className="mt-0.5" checked={v[i.key]} onChange={(e) => setV((x) => ({ ...x, [i.key]: e.target.checked }))} />
          <span>
            <span className="font-semibold">{i.label}</span>
            <span className="block text-[12px] text-muted">{i.hint}</span>
          </span>
        </label>
      ))}
      <label className="block text-[13px]">
        <span className="font-semibold">Days to keep ID document files after a decision</span>
        <span className="block text-[12px] text-muted">The file is deleted after this many days. Only the result is kept. Agree the period with your lawyer.</span>
        <input
          type="number"
          min={0}
          max={3650}
          className="mt-1 w-28 rounded border border-line px-2 py-1"
          value={v.idDocumentRetentionDays}
          onChange={(e) => setV((x) => ({ ...x, idDocumentRetentionDays: Math.max(0, Math.min(3650, Math.floor(Number(e.target.value) || 0))) }))}
        />
      </label>
      <label className="block text-[13px]">
        <span className="font-semibold">Days to keep the outgoing message log</span>
        <span className="block text-[12px] text-muted">Records of emails, texts and pushes (address, subject, text, delivery result) are deleted after this many days. 0 keeps them for now. Agree the period with your lawyer.</span>
        <input
          type="number"
          min={0}
          max={3650}
          className="mt-1 w-28 rounded border border-line px-2 py-1"
          value={v.outboundMessageRetentionDays}
          onChange={(e) => setV((x) => ({ ...x, outboundMessageRetentionDays: Math.max(0, Math.min(3650, Math.floor(Number(e.target.value) || 0))) }))}
        />
      </label>
      <SaveBar pending={pending} flash={flash} error={error} disabled={JSON.stringify(v) === JSON.stringify(current)} />
    </form>
  );
}

// ---------------- Company details and social links ----------------
const SOCIAL_FIELDS = [
  ['website', 'Website'],
  ['instagram', 'Instagram'],
  ['tiktok', 'TikTok'],
  ['whatsapp', 'WhatsApp'],
  ['x', 'X'],
] as const;

export function CompanyLinksForm({ brand, legal }: { brand: SettingsResponse['brand']; legal: SettingsResponse['legal'] }) {
  const { pending, error, flash, save } = useSave();
  const id = useId();
  const [social, setSocial] = useState(brand.social);
  const [co, setCo] = useState({ companyName: legal.companyName, companyAddress: legal.companyAddress, governingLaw: legal.governingLaw, disputeCourts: legal.disputeCourts, reviewedByLawyer: legal.reviewedByLawyer });
  const dirty = JSON.stringify({ social, co }) !== JSON.stringify({ social: brand.social, co: { companyName: legal.companyName, companyAddress: legal.companyAddress, governingLaw: legal.governingLaw, disputeCourts: legal.disputeCourts, reviewedByLawyer: legal.reviewedByLawyer } });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void (async () => {
          const ok = await save('PUT', '/v1/admin/settings/brand', { ...brand, social }, 'Social links saved');
          if (ok) await save('PUT', '/v1/admin/settings/legal', { ...legal, ...co }, 'Company details saved');
        })();
      }}
      className="space-y-4"
    >
      {SOCIAL_FIELDS.map(([k, label]) => (
        <F key={k} id={`${id}-${k}`} label={label} hint="Full https link. Leave empty to hide the icon.">
          <input id={`${id}-${k}`} className="input" type="url" value={social[k]} onChange={(e) => setSocial((x) => ({ ...x, [k]: e.target.value }))} />
        </F>
      ))}
      <F id={`${id}-cn`} label="Company name" hint="Shown in the legal documents.">
        <input id={`${id}-cn`} className="input" value={co.companyName} onChange={(e) => setCo((x) => ({ ...x, companyName: e.target.value }))} maxLength={160} />
      </F>
      <F id={`${id}-ca`} label="Company address">
        <input id={`${id}-ca`} className="input" value={co.companyAddress} onChange={(e) => setCo((x) => ({ ...x, companyAddress: e.target.value }))} maxLength={300} />
      </F>
      <F id={`${id}-gl`} label="Governing law" hint="Set with your lawyer.">
        <input id={`${id}-gl`} className="input" value={co.governingLaw} onChange={(e) => setCo((x) => ({ ...x, governingLaw: e.target.value }))} maxLength={200} />
      </F>
      <F id={`${id}-dc`} label="Courts or arbitration for disputes" hint="Set with your lawyer.">
        <input id={`${id}-dc`} className="input" value={co.disputeCourts} onChange={(e) => setCo((x) => ({ ...x, disputeCourts: e.target.value }))} maxLength={200} />
      </F>
      <label className="flex items-start gap-2.5 text-[13px]">
        <input type="checkbox" className="mt-0.5" checked={co.reviewedByLawyer} onChange={(e) => setCo((x) => ({ ...x, reviewedByLawyer: e.target.checked }))} />
        <span>
          <span className="font-semibold">A UAE lawyer has reviewed the legal documents</span>
          <span className="block text-[12px] text-muted">Only tick this after a real review. It removes the draft notice in the apps.</span>
        </span>
      </label>
      <SaveBar pending={pending} flash={flash} error={error} disabled={!dirty} />
    </form>
  );
}

export function ContentChecksForm({ current, aiConfigured }: { current: SettingsResponse['contentChecks']; aiConfigured: boolean }) {
  const { pending, error, flash, save } = useSave();
  const [v, setV] = useState(current);
  const items: { key: keyof typeof current; label: string; hint: string }[] = [
    {
      key: 'autoDeclineOnRuleFailures',
      label: 'Send content back automatically when an agreed rule fails',
      hint: 'Missing tag, hashtag, offer code or disclosure, wrong platform, or a video over the agreed length. The creator gets a report; no revision is used. Judgement items always stay with the business.',
    },
    { key: 'spellCheck', label: 'Check caption spelling (English)', hint: 'Shown to the creator and the business as advice.' },
    { key: 'blockOnSpelling', label: 'Treat spelling mistakes as a reason to send content back', hint: 'Off by default: brand names and slang can look like mistakes.' },
    {
      key: 'aiAdvisory',
      label: 'AI notes for the business reviewer',
      hint: aiConfigured
        ? 'Advisory only. The notes never approve, decline or affect payment.'
        : 'Not available: no AI provider key is set on the server. Turning this on shows reviewers that notes are not set up.',
    },
  ];
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save('PUT', '/v1/admin/settings/content_checks', v, 'Content check settings saved');
      }}
      className="space-y-4"
    >
      {items.map((i) => (
        <label key={i.key} className="flex items-start gap-2.5 text-[13px]">
          <input type="checkbox" className="mt-0.5" checked={v[i.key]} onChange={(e) => setV((x) => ({ ...x, [i.key]: e.target.checked }))} />
          <span>
            <span className="font-semibold">{i.label}</span>
            <span className="block text-[12px] text-muted">{i.hint}</span>
          </span>
        </label>
      ))}
      <SaveBar pending={pending} flash={flash} error={error} disabled={JSON.stringify(v) === JSON.stringify(current)} />
    </form>
  );
}

export function MatchingForm({ current, aiConfigured }: { current: SettingsResponse['matching']; aiConfigured: boolean }) {
  const { pending, error, flash, save } = useSave();
  const [v, setV] = useState(current);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save('PUT', '/v1/admin/settings/matching', v, 'Match assistant settings saved');
      }}
      className="space-y-4"
    >
      <p className="text-[13px] text-muted">
        The match assistant ranks creators with fixed rules: what they post, who follows them, price against the budget, and engagement. Those rules always decide the order.
      </p>
      <label className="flex items-start gap-2.5 text-[13px]">
        <input type="checkbox" className="mt-0.5" checked={v.aiBriefReading} onChange={(e) => setV({ aiBriefReading: e.target.checked })} />
        <span>
          <span className="font-semibold">Let an AI model help read the business&apos;s brief</span>
          <span className="block text-[12px] text-muted">
            {aiConfigured
              ? 'The model only picks categories and keywords from the brief text. It sees no creator data and never ranks, prices or decides anything. Businesses are told when it was used.'
              : 'Not available: no AI provider key is set on the server. Briefs are read with word lists until one is added.'}
          </span>
        </span>
      </label>
      <SaveBar pending={pending} flash={flash} error={error} disabled={JSON.stringify(v) === JSON.stringify(current)} />
    </form>
  );
}

export function AssistantForm({ current, aiConfigured }: { current: SettingsResponse['assistant']; aiConfigured: boolean }) {
  const { pending, error, flash, save } = useSave();
  const [v, setV] = useState(current);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save('PUT', '/v1/admin/settings/assistant', v, 'Help assistant settings saved');
      }}
      className="space-y-4"
    >
      <p className="text-[13px] text-muted">
        The help assistant answers customers from the published help articles and their own account. Keep the articles up to date; they are what it knows. It cannot change deals, money or accounts, and it sends refunds and disputes to the support team.
      </p>
      <label className="flex items-start gap-2.5 text-[13px]">
        <input type="checkbox" className="mt-0.5" checked={v.aiAnswers} onChange={(e) => setV({ aiAnswers: e.target.checked })} />
        <span>
          <span className="font-semibold">Let an AI model write the answers</span>
          <span className="block text-[12px] text-muted">
            {aiConfigured
              ? 'The model gets the help articles, the platform settings and the asking customer’s own deals and verification status. Customers are told an AI wrote the answer. If it fails, the assistant quotes the best help article instead.'
              : 'Not available: no AI provider key is set on the server. Until then the assistant quotes the best matching help article.'}
          </span>
        </span>
      </label>
      <SaveBar pending={pending} flash={flash} error={error} disabled={JSON.stringify(v) === JSON.stringify(current)} />
    </form>
  );
}

export function PayoutReleaseForm({ current }: { current: SettingsResponse['payoutRelease'] }) {
  const { pending, error, flash, save } = useSave();
  const [v, setV] = useState(current);
  const [reason, setReason] = useState('');
  const ids = { days: useId(), reason: useId() };
  const changed = JSON.stringify(v) !== JSON.stringify(current);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save('PUT', '/v1/admin/settings/payout_release', { ...v, reason: reason.trim() }, 'Cash-out settings saved');
      }}
      className="space-y-4"
    >
      <label className="flex items-start gap-2.5 text-[13px]">
        <input type="checkbox" className="mt-0.5" checked={v.creatorCashOut} onChange={(e) => setV((x) => ({ ...x, creatorCashOut: e.target.checked }))} />
        <span>
          <span className="font-semibold">Creators cash out approved work themselves</span>
          <span className="block text-[12px] text-muted">
            After approval (UGC) or a confirmed live post, the deal waits for the hold below, then the creator can start the payout. Off: the team pays out from the payouts queue.
            Confirm the payment provider and your legal terms support this before turning it on in production.
          </span>
        </span>
      </label>
      <div className="space-y-1">
        <label htmlFor={ids.days} className="text-[13px] font-semibold">
          Hold before cash out (days)
        </label>
        <input id={ids.days} type="number" min={0} max={30} className="input w-28" value={v.holdDays} onChange={(e) => setV((x) => ({ ...x, holdDays: Math.max(0, Math.min(30, Number(e.target.value) || 0)) }))} />
        <p className="text-[12px] text-muted">Applies to deals approved after you save. A dispute during the hold blocks cash out.</p>
      </div>
      <div className="space-y-1">
        <label htmlFor={ids.reason} className="text-[13px] font-semibold">
          Reason for the change
        </label>
        <input id={ids.reason} className="input w-full" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Recorded in the audit log" />
      </div>
      <SaveBar pending={pending} flash={flash} error={error} permission="finance.payout" disabled={!changed || reason.trim().length < 5} />
    </form>
  );
}
