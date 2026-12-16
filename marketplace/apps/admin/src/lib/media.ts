/** Routes a signed API storage URL through the console's media pass-through (see /api/media). */
export function mediaSrc(url: string | null | undefined): string | null {
  return url ? `/api/media?src=${encodeURIComponent(url)}` : null;
}
