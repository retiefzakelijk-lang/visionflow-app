/**
 * Engagement rate = (avg likes + avg comments) / followers, in basis points.
 * Only calculated when enough valid data exists (spec §6.2 C4); otherwise null.
 */
export function engagementBps(input: {
  followers: number | null | undefined;
  avgLikes: number | null | undefined;
  avgComments: number | null | undefined;
}): number | null {
  const { followers, avgLikes, avgComments } = input;
  if (!followers || followers < 100) return null;
  if (avgLikes == null || avgComments == null) return null;
  return Math.round(((avgLikes + avgComments) / followers) * 10000);
}

export function formatCompactNumber(n: number | null | undefined, locale = 'en'): string {
  if (n == null) return '—';
  return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(n);
}

export function formatPercentBps(bps: number | null | undefined): string {
  if (bps == null) return '—';
  return `${(bps / 100).toFixed(1)}%`;
}
