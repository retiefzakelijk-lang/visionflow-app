import type { Platform } from '@cm/shared';

/**
 * Confirms a live post through the platform's API (for example, an Instagram or TikTok account
 * the creator connected). No adapter is connected yet, so the default returns 'not_connected'
 * and the business confirms the post by opening the link. Never report 'verified' without
 * a real check.
 */
export interface SocialVerificationProvider {
  readonly name: string;
  verify(input: { url: string; platform: Platform }): Promise<{ status: 'not_connected' | 'verified' | 'not_found' | 'error'; detail: string }>;
}

export class NotConnectedSocialVerification implements SocialVerificationProvider {
  readonly name = 'none';
  async verify() {
    return {
      status: 'not_connected' as const,
      detail: 'Automatic post checking is not connected yet. Open the link to confirm the post is live and public.',
    };
  }
}
