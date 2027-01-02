/**
 * API error model. The API returns `{ error: { code, message, fields? } }`.
 * Screens show `message`; forms map `fields` onto inputs.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string>;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, fields: Record<string, string> = {}, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.details = details;
  }

  get isNetwork() {
    return this.code === 'NETWORK_ERROR';
  }

  get isUnauthorized() {
    return this.status === 401;
  }
}

export const NETWORK_MESSAGE = "We couldn't reach the server. Check your connection and try again.";
export const GENERIC_MESSAGE = 'Something went wrong on our side. Please try again.';

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Builds an ApiError from an HTTP status and a parsed (or unparsable) body. */
export function toApiError(status: number, body: unknown): ApiError {
  if (isRecord(body) && isRecord(body.error)) {
    const e = body.error;
    const fields: Record<string, string> = {};
    if (isRecord(e.fields)) {
      for (const [k, v] of Object.entries(e.fields)) {
        if (typeof v === 'string') fields[k] = v;
      }
    }
    const message = typeof e.message === 'string' && e.message.trim() ? e.message : defaultMessage(status);
    const code = typeof e.code === 'string' ? e.code : `HTTP_${status}`;
    const { code: _c, message: _m, fields: _f, ...rest } = e;
    return new ApiError(status, code, message, fields, Object.keys(rest).length ? rest : undefined);
  }
  return new ApiError(status, `HTTP_${status}`, defaultMessage(status));
}

export function defaultMessage(status: number): string {
  if (status === 401) return 'Your session has expired. Please sign in again.';
  if (status === 403) return "You don't have permission to do that.";
  if (status === 404) return "We couldn't find what you were looking for.";
  if (status === 409) return 'This item changed since you opened it. Refresh and try again.';
  if (status === 413) return 'This file is larger than allowed.';
  if (status === 429) return 'Too many attempts. Please wait a moment and try again.';
  return GENERIC_MESSAGE;
}

export function networkError(): ApiError {
  return new ApiError(0, 'NETWORK_ERROR', NETWORK_MESSAGE);
}

/** Short code from an internal-error response, so a person can quote it to support. Empty when there is none. */
export function errorReference(err: unknown): string {
  if (!(err instanceof ApiError) || err.code !== 'INTERNAL') return '';
  const id = (err.details as { requestId?: unknown } | undefined)?.requestId;
  return typeof id === 'string' && /^[0-9a-f-]{8,40}$/i.test(id) ? id.slice(0, 8).toUpperCase() : '';
}

/** Human message for any thrown value. Internal errors end with a reference for support. */
export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    const ref = errorReference(err);
    return ref ? `${err.message} Reference: ${ref}.` : err.message;
  }
  if (err instanceof Error && err.message) return err.message;
  return GENERIC_MESSAGE;
}

/**
 * Maps API field paths (e.g. "terms.price", "body.email", "email") onto form field names.
 * `aliases` lets a form rename API paths (e.g. { 'terms.price': 'price' }).
 * Returns the mapped field errors and any messages that did not match a known field.
 */
export function mapFieldErrors(
  err: unknown,
  knownFields: readonly string[],
  aliases: Record<string, string> = {},
): { fields: Record<string, string>; unmatched: string[] } {
  const out: Record<string, string> = {};
  const unmatched: string[] = [];
  if (!(err instanceof ApiError)) return { fields: out, unmatched };
  for (const [path, msg] of Object.entries(err.fields)) {
    const candidates = [aliases[path], path, path.replace(/^(body|terms)\./, ''), path.split('.').pop() ?? path].filter(
      (c): c is string => !!c,
    );
    const hit = candidates.find((c) => knownFields.includes(c));
    if (hit) {
      if (!out[hit]) out[hit] = msg;
    } else {
      unmatched.push(msg);
    }
  }
  return { fields: out, unmatched };
}
