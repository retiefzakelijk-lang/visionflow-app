import type { FieldValues, Path, Resolver, UseFormSetError } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { ZodType } from 'zod';
import { errorMessage, mapFieldErrors } from '@/api/errors';

/**
 * Applies API field errors to a react-hook-form instance and returns a form-level message
 * (null when every error was shown next to its field).
 */
export function applyApiErrors<T extends FieldValues>(
  err: unknown,
  setError: UseFormSetError<T>,
  fields: readonly string[],
  aliases: Record<string, string> = {},
): string | null {
  const { fields: mapped, unmatched } = mapFieldErrors(err, fields, aliases);
  for (const [name, message] of Object.entries(mapped)) {
    setError(name as Path<T>, { type: 'server', message });
  }
  if (unmatched.length) return `${errorMessage(err)} ${unmatched.join(' ')}`.trim();
  return Object.keys(mapped).length ? null : errorMessage(err);
}

/** Converts empty strings to null so optional API fields validate as "not provided". */
export function emptyToNull<T extends Record<string, unknown>>(values: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(values)) out[k] = typeof v === 'string' && v.trim() === '' ? null : v;
  return out as T;
}

/** Zod resolver that runs `prepare` on the raw form values first (e.g. string -> number). */
export function preparedResolver<T extends FieldValues>(schema: ZodType, prepare: (values: T) => unknown): Resolver<T> {
  const base = zodResolver(schema as never) as unknown as Resolver<FieldValues>;
  return ((values: T, ctx: unknown, opts: unknown) => base(prepare(values) as FieldValues, ctx, opts as never)) as unknown as Resolver<T>;
}
