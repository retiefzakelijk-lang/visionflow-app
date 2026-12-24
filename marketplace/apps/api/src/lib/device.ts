/** A readable device name from a user agent. Only a coarse label is kept in the response. */
export function describeDevice(ua: string | null): string {
  if (!ua) return 'Unknown device';
  const u = ua.toLowerCase();
  if (u.includes('okhttp') || u.includes('android')) return 'Android app';
  if (u.includes('cfnetwork') || u.includes('iphone') || u.includes('ios')) return 'iPhone app';
  if (u.includes('expo')) return 'Mobile app';
  if (u.includes('edg/')) return 'Edge browser';
  if (u.includes('firefox')) return 'Firefox browser';
  if (u.includes('chrome')) return 'Chrome browser';
  if (u.includes('safari')) return 'Safari browser';
  return 'Other device';
}
