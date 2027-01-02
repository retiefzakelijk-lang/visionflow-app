/**
 * Support reference for internal (500) API errors. The API puts a server-made request id in the
 * error body; people quote the first 8 characters to support. Any other error, or a malformed id,
 * gives an empty string so nothing unexpected is ever shown.
 */
export function supportReference(code: unknown, requestId: unknown): string {
  if (code !== 'INTERNAL') return '';
  return typeof requestId === 'string' && /^[0-9a-f-]{8,40}$/i.test(requestId) ? requestId.slice(0, 8).toUpperCase() : '';
}
