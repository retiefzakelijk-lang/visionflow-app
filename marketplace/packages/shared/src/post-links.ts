/**
 * Checks on a submitted live-post link.
 *
 * The URL check is objective (right platform, a post rather than a profile). It does NOT prove
 * the post is live or public: that needs the platform's API through a connected account.
 * Until a verification provider is connected, `verification` stays 'not_connected' and the
 * business confirms the post by opening it.
 */
import { PLATFORM_LABELS, type Platform } from './constants';

export interface PostLinkCheck {
  urlStatus: 'pass' | 'fail';
  /** Plain-language problem with the link, or null. */
  urlDetail: string | null;
  verification: 'not_connected' | 'verified' | 'not_found' | 'error';
  verificationDetail: string;
  checkedAt: string;
}

const HOSTS: Record<Platform, RegExp> = {
  instagram: /^(www\.)?instagram\.com$/i,
  tiktok: /^((www|vm|vt|m)\.)?tiktok\.com$/i,
  youtube: /^((www|m)\.)?youtube\.com$|^youtu\.be$/i,
};

/** Path shapes for a single post (not a profile or the home page). */
const POST_PATHS: Record<Platform, RegExp> = {
  instagram: /^\/(p|reel|reels|tv|stories)\/[^/]+/i,
  tiktok: /^\/(@[^/]+\/(video|photo)\/\d+|t\/\w+|\w{6,})/i,
  youtube: /^\/(watch|shorts\/[\w-]+|live\/[\w-]+|[\w-]{8,})/i,
};

export function checkPostUrl(url: string, platform: Platform): { status: 'pass' | 'fail'; detail: string | null } {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return { status: 'fail', detail: 'This is not a valid link.' };
  }
  if (u.protocol !== 'https:') return { status: 'fail', detail: 'Use the https:// link to the post.' };
  const label = PLATFORM_LABELS[platform];
  if (!HOSTS[platform].test(u.hostname)) return { status: 'fail', detail: `This link is not from ${label}. Copy the link from the post on ${label}.` };
  if (!POST_PATHS[platform].test(u.pathname) || (platform === 'youtube' && u.pathname === '/watch' && !u.searchParams.get('v'))) {
    return { status: 'fail', detail: `This looks like a profile or home page. Open the post on ${label}, tap Share and copy its link.` };
  }
  return { status: 'pass', detail: null };
}
