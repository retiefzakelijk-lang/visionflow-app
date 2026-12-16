import { Search } from 'lucide-react';
import type { ReactNode } from 'react';

/** Plain GET form: filters live in the URL, work without JavaScript and survive reloads. */
export function FilterForm({ children, action, resetHref }: { children: ReactNode; action: string; resetHref?: string }) {
  return (
    <form method="get" action={action} className="flex w-full flex-wrap items-end gap-3" role="search">
      {children}
      <button type="submit" className="btn btn-primary">
        <Search aria-hidden className="size-4" /> Apply
      </button>
      {resetHref && (
        <a href={resetHref} className="btn btn-ghost">
          Clear
        </a>
      )}
    </form>
  );
}

export function FilterSelect({ name, label, value, options, allLabel = 'All' }: { name: string; label: string; value?: string; options: { value: string; label: string }[]; allLabel?: string }) {
  return (
    <div className="min-w-[180px]">
      <label htmlFor={`f-${name}`} className="field-label">
        {label}
      </label>
      <select id={`f-${name}`} name={name} defaultValue={value ?? ''} className="input">
        <option value="">{allLabel}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function FilterInput({ name, label, value, placeholder, width = 'w-64' }: { name: string; label: string; value?: string; placeholder?: string; width?: string }) {
  return (
    <div className={width}>
      <label htmlFor={`f-${name}`} className="field-label">
        {label}
      </label>
      <input id={`f-${name}`} name={name} defaultValue={value ?? ''} placeholder={placeholder} className="input" />
    </div>
  );
}
