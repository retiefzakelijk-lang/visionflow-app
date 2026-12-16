'use client';
import { useId, useMemo, useState, type FormEvent } from 'react';
import { Loader2, Save } from 'lucide-react';
import { FEE_MODES, calculateQuote, formatBps, parseMajorToMinor, validateFeeSettings, type FeeMode, type FeeSettings } from '@cm/shared';
import { humanize, minorToMajor, money } from '@/lib/format';
import { Flash, FormError } from './actions';
import { Modal } from './modal';
import { FEE_MODE_ADMIN_COPY, QuoteBreakdown } from './quote';
import { useCan } from './staff-context';
import { useSave } from './use-save';

const pctToBps = (s: string): number | null => {
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(s.trim())) return null;
  const v = Math.round(Number(s) * 100);
  return v >= 0 && v <= 10000 ? v : null;
};
const bpsToPct = (b: number) => String(b / 100);

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: React.ReactNode }) {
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

export function FeeSettingsForm({ current }: { current: FeeSettings }) {
  const can = useCan();
  const id = useId();
  const { pending, error, fields, flash, save } = useSave();
  const [mode, setMode] = useState<FeeMode>(current.mode);
  const [commission, setCommission] = useState(bpsToPct(current.commissionBps));
  const [split, setSplit] = useState(bpsToPct(current.splitBusinessShareBps));
  const [minC, setMinC] = useState(bpsToPct(current.minCommissionBps));
  const [maxC, setMaxC] = useState(bpsToPct(current.maxCommissionBps));
  const [minPrice, setMinPrice] = useState(minorToMajor(current.minDealPrice));
  const [maxPrice, setMaxPrice] = useState(minorToMajor(current.maxDealPrice));
  const [taxEnabled, setTaxEnabled] = useState(current.tax.enabled);
  const [taxRate, setTaxRate] = useState(bpsToPct(current.tax.rateBps));
  const [taxLabel, setTaxLabel] = useState(current.tax.label);
  const [samplePrice, setSamplePrice] = useState('1000');
  const [promoBusiness, setPromoBusiness] = useState(false);
  const [promoCreator, setPromoCreator] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const draft = useMemo((): { settings: FeeSettings | null; problems: Record<string, string>; rule: string | null } => {
    const problems: Record<string, string> = {};
    const commissionBps = pctToBps(commission);
    const splitBps = pctToBps(split);
    const minBps = pctToBps(minC);
    const maxBps = pctToBps(maxC);
    const rateBps = pctToBps(taxRate);
    const minDeal = parseMajorToMinor(minPrice);
    const maxDeal = parseMajorToMinor(maxPrice);
    if (commissionBps === null) problems.commissionBps = 'Enter a percentage between 0 and 100';
    if (splitBps === null) problems.splitBusinessShareBps = 'Enter a percentage between 0 and 100';
    if (minBps === null) problems.minCommissionBps = 'Enter a percentage';
    if (maxBps === null) problems.maxCommissionBps = 'Enter a percentage';
    if (rateBps === null) problems['tax.rateBps'] = 'Enter a percentage';
    if (!minDeal) problems.minDealPrice = 'Enter an amount like 100';
    if (!maxDeal) problems.maxDealPrice = 'Enter an amount like 500000';
    if (!taxLabel.trim()) problems['tax.label'] = 'Enter a label, e.g. VAT';
    if (Object.keys(problems).length) return { settings: null, problems, rule: null };
    const settings: FeeSettings = {
      mode,
      commissionBps: commissionBps!,
      splitBusinessShareBps: splitBps!,
      minCommissionBps: minBps!,
      maxCommissionBps: maxBps!,
      minDealPrice: minDeal!,
      maxDealPrice: maxDeal!,
      tax: { enabled: taxEnabled, rateBps: rateBps!, label: taxLabel.trim() },
    };
    try {
      validateFeeSettings(settings);
      return { settings, problems, rule: null };
    } catch (e) {
      return { settings: null, problems, rule: (e as Error).message };
    }
  }, [mode, commission, split, minC, maxC, minPrice, maxPrice, taxEnabled, taxRate, taxLabel]);

  const sample = parseMajorToMinor(samplePrice);
  const promo = { business: promoBusiness, creator: promoCreator };
  const preview = draft.settings && sample && sample > 0 ? calculateQuote(sample, draft.settings, promo) : null;
  const currentPreview = sample && sample > 0 ? calculateQuote(sample, current, promo) : null;
  const allowed = !!can('settings.manage');
  const errs = { ...draft.problems, ...fields };

  const changes: [string, string, string][] = [];
  if (draft.settings) {
    const s = draft.settings;
    const add = (label: string, a: string, b: string) => a !== b && changes.push([label, a, b]);
    add('Fee mode', humanize(current.mode), humanize(s.mode));
    add('Commission', formatBps(current.commissionBps), formatBps(s.commissionBps));
    add('Business share (split)', formatBps(current.splitBusinessShareBps), formatBps(s.splitBusinessShareBps));
    add('Commission range', `${formatBps(current.minCommissionBps)}–${formatBps(current.maxCommissionBps)}`, `${formatBps(s.minCommissionBps)}–${formatBps(s.maxCommissionBps)}`);
    add('Deal price range', `${money(current.minDealPrice)} – ${money(current.maxDealPrice)}`, `${money(s.minDealPrice)} – ${money(s.maxDealPrice)}`);
    add('Tax', current.tax.enabled ? `${current.tax.label} ${formatBps(current.tax.rateBps)}` : 'Off', s.tax.enabled ? `${s.tax.label} ${formatBps(s.tax.rateBps)}` : 'Off');
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (draft.settings && changes.length) setConfirmOpen(true);
  }

  return (
    <div className="grid gap-5 2xl:grid-cols-[minmax(0,1fr)_420px] xl:grid-cols-[minmax(0,1fr)_380px]">
      <form onSubmit={onSubmit} className="card space-y-5 p-5" aria-describedby={`${id}-scope`}>
        <p id={`${id}-scope`} className="text-[13px] text-muted">
          Changes apply to new offers and checkouts. Agreed deals keep the fee calculation stored when they were paid.
        </p>
        <fieldset>
          <legend className="field-label">Who pays the platform fee</legend>
          <div className="mt-1 grid gap-2 sm:grid-cols-2">
            {FEE_MODES.map((m) => (
              <label key={m} className={`flex cursor-pointer gap-2.5 rounded-[12px] border p-3 text-[13px] ${mode === m ? 'border-navy-900 bg-navy-50' : 'border-line bg-white'}`}>
                <input type="radio" name="mode" value={m} checked={mode === m} onChange={() => setMode(m)} disabled={!allowed} className="mt-0.5" />
                <span>
                  <span className="block font-semibold text-navy-900">{humanize(m)}</span>
                  <span className="block text-[12px] text-muted">{FEE_MODE_ADMIN_COPY[m]}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field id={`${id}-c`} label="Commission %" error={errs.commissionBps} hint="Of the deal price">
            <input id={`${id}-c`} className="input" inputMode="decimal" value={commission} onChange={(e) => setCommission(e.target.value)} disabled={!allowed || mode === 'platform_absorbs_fee'} aria-invalid={!!errs.commissionBps} />
          </Field>
          <Field id={`${id}-min`} label="Min. commission %" error={errs.minCommissionBps}>
            <input id={`${id}-min`} className="input" inputMode="decimal" value={minC} onChange={(e) => setMinC(e.target.value)} disabled={!allowed} aria-invalid={!!errs.minCommissionBps} />
          </Field>
          <Field id={`${id}-max`} label="Max. commission %" error={errs.maxCommissionBps}>
            <input id={`${id}-max`} className="input" inputMode="decimal" value={maxC} onChange={(e) => setMaxC(e.target.value)} disabled={!allowed} aria-invalid={!!errs.maxCommissionBps} />
          </Field>
          {mode === 'split_fee' && (
            <Field id={`${id}-s`} label="Business share %" error={errs.splitBusinessShareBps} hint="The creator pays the rest">
              <input id={`${id}-s`} className="input" inputMode="decimal" value={split} onChange={(e) => setSplit(e.target.value)} disabled={!allowed} aria-invalid={!!errs.splitBusinessShareBps} />
            </Field>
          )}
          <Field id={`${id}-mp`} label="Min. deal price (AED)" error={errs.minDealPrice}>
            <input id={`${id}-mp`} className="input" inputMode="decimal" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} disabled={!allowed} aria-invalid={!!errs.minDealPrice} />
          </Field>
          <Field id={`${id}-xp`} label="Max. deal price (AED)" error={errs.maxDealPrice}>
            <input id={`${id}-xp`} className="input" inputMode="decimal" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} disabled={!allowed} aria-invalid={!!errs.maxDealPrice} />
          </Field>
        </div>
        <fieldset className="rounded-[12px] border border-line p-4">
          <legend className="px-1 text-[12px] font-semibold">Tax on the platform fee</legend>
          <label className="inline-flex items-center gap-2 text-[13px]">
            <input type="checkbox" checked={taxEnabled} onChange={(e) => setTaxEnabled(e.target.checked)} disabled={!allowed} /> Charge tax on the business fee
          </label>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <Field id={`${id}-tr`} label="Rate (%)" error={errs['tax.rateBps']}>
              <input id={`${id}-tr`} className="input" inputMode="decimal" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} disabled={!allowed || !taxEnabled} aria-invalid={!!errs['tax.rateBps']} />
            </Field>
            <Field id={`${id}-tl`} label="Label shown at checkout" error={errs['tax.label']}>
              <input id={`${id}-tl`} className="input" value={taxLabel} onChange={(e) => setTaxLabel(e.target.value)} disabled={!allowed || !taxEnabled} maxLength={60} aria-invalid={!!errs['tax.label']} />
            </Field>
          </div>
          <p className="field-hint">Only enable once the tax treatment has been confirmed by an adviser.</p>
        </fieldset>
        {draft.rule && <FormError message={`These settings are not valid: ${draft.rule}.`} />}
        <FormError message={error} />
        <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
          <span className="text-[12px] text-muted">{!allowed ? 'Requires the "settings.manage" permission' : changes.length ? `${changes.length} change${changes.length === 1 ? '' : 's'} not saved` : 'No changes'}</span>
          <div className="flex items-center gap-3">
            <Flash message={flash} />
            <button type="submit" className="btn btn-primary" disabled={!allowed || !draft.settings || !changes.length}>
              <Save aria-hidden className="size-4" /> Review and save
            </button>
          </div>
        </div>
      </form>

      <aside className="card h-fit p-5 xl:sticky xl:top-4" aria-live="polite">
        <h2 className="text-[14px] font-semibold text-navy-900">Live quote preview</h2>
        <p className="mt-0.5 text-[12px] text-muted">Calculated with the same function the API uses for checkout.</p>
        <div className="mt-4 grid grid-cols-[1fr_auto] items-end gap-3">
          <Field id={`${id}-sp`} label="Sample deal price (AED)">
            <input id={`${id}-sp`} className="input" inputMode="decimal" value={samplePrice} onChange={(e) => setSamplePrice(e.target.value)} />
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap gap-4 text-[12.5px]">
          <label className="inline-flex items-center gap-1.5">
            <input type="checkbox" checked={promoBusiness} onChange={(e) => setPromoBusiness(e.target.checked)} /> Business promotion
          </label>
          <label className="inline-flex items-center gap-1.5">
            <input type="checkbox" checked={promoCreator} onChange={(e) => setPromoCreator(e.target.checked)} /> Creator promotion
          </label>
        </div>
        <div className="mt-4 border-t border-line pt-4">
          {preview ? <QuoteBreakdown quote={preview} /> : <p className="text-[13px] text-muted">{draft.settings ? 'Enter a sample price.' : 'Fix the highlighted settings to see a preview.'}</p>}
        </div>
        {preview && currentPreview && changes.length > 0 && (
          <p className="mt-3 rounded-[10px] bg-cream-50 px-3 py-2 text-[12px] text-muted">
            Currently saved: business pays {money(currentPreview.businessTotal)}, creator receives {money(currentPreview.creatorPayout)}, platform earns {money(currentPreview.platformRevenue)}.
          </p>
        )}
      </aside>

      <Modal open={confirmOpen} onClose={() => setConfirmOpen(false)} title="Save fee settings">
        <div className="space-y-4">
          <p className="text-[13px]">These changes affect every new offer and checkout immediately. The previous values are kept in the audit log.</p>
          <table className="dt">
            <thead>
              <tr>
                <th>Setting</th>
                <th>Current</th>
                <th>New</th>
              </tr>
            </thead>
            <tbody>
              {changes.map(([k, a, b]) => (
                <tr key={k}>
                  <td className="font-medium">{k}</td>
                  <td className="text-muted">{a}</td>
                  <td className="font-semibold text-navy-900">{b}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <FormError message={error} />
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => setConfirmOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={pending}
              onClick={async () => {
                if (draft.settings && (await save('PUT', '/v1/admin/settings/fees', draft.settings, 'Fee settings saved'))) setConfirmOpen(false);
              }}
            >
              {pending && <Loader2 aria-hidden className="size-4 animate-spin" />}
              Save fee settings
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
