export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

export function iso(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  return (d instanceof Date ? d : new Date(d)).toISOString();
}

export function maskReference(ref: string | null | undefined): string | null {
  if (!ref) return null;
  return ref.length <= 6 ? '••••' : `••••${ref.slice(-6)}`;
}
