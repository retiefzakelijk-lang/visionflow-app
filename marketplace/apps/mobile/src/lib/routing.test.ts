import { describe, expect, it } from 'vitest';
import type { MeUser } from '@cm/shared';
import { homeRouteFor } from './routing';

const base: MeUser = {
  id: 'u',
  email: 'a@b.c',
  fullName: 'A',
  role: 'business',
  status: 'active',
  emailVerified: true,
  phone: null,
  phoneVerified: true,
  phoneRequired: true,
  mfaEnabled: false,
  permissions: [],
  marketingConsent: false,
  business: null,
  creator: null,
};

describe('homeRouteFor', () => {
  it('sends signed-out and unverified users to auth screens', () => {
    expect(homeRouteFor(null)).toBe('/welcome');
    expect(homeRouteFor({ ...base, emailVerified: false })).toBe('/verify');
    expect(homeRouteFor({ ...base, phoneVerified: false })).toBe('/verify-phone');
    expect(homeRouteFor({ ...base, phoneVerified: false, phoneRequired: false })).toBe('/onboarding/business-details');
  });

  it('walks businesses through onboarding', () => {
    expect(homeRouteFor(base)).toBe('/onboarding/business-details');
    const business = { id: 'b', name: 'B', status: 'pending_review' as const, logoUrl: null, onboardingComplete: false, legalStatus: 'pending' as const };
    expect(homeRouteFor({ ...base, business })).toBe('/onboarding/business-preferences');
    expect(homeRouteFor({ ...base, business: { ...business, onboardingComplete: true } })).toBe('/discover');
    expect(homeRouteFor({ ...base, business: { ...business, onboardingComplete: true, legalStatus: 'not_submitted' } })).toBe('/legal');
  });

  it('keeps draft creators on the onboarding hub', () => {
    const creator = { id: 'c', displayName: 'C', status: 'draft' as const, permitStatus: 'none' as never, avatarUrl: null, payoutStatus: 'not_started' as const, identityStatus: 'not_submitted' as const };
    const u = { ...base, role: 'creator' as const };
    expect(homeRouteFor(u)).toBe('/onboarding/creator-profile');
    expect(homeRouteFor({ ...u, creator })).toBe('/onboarding/creator');
    expect(homeRouteFor({ ...u, creator: { ...creator, status: 'pending_review' } })).toBe('/opportunities');
  });

  it('routes staff away from the customer app', () => {
    expect(homeRouteFor({ ...base, role: 'admin' })).toBe('/staff');
  });
});
