/** Helpers for the "Download my data" screen. The server builds the file; the app only shows or shares it. */

/** A copy is only requested when the person typed their password (the server checks it too). */
export function canRequestExport(password: string): boolean {
  return password.length > 0 && password.length <= 200;
}

/** Turns the server answer into text for the share sheet. Throws for anything that is not a plain object. */
export function exportToShareText(data: unknown): string {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('The data copy came back in an unexpected form. Please try again.');
  }
  return JSON.stringify(data, null, 2);
}
