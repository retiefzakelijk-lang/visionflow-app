import type { MeUser } from '@cm/shared';

/** Where a user belongs right now, based on role, verification and onboarding progress. */
export function homeRouteFor(user: MeUser | null | undefined): string {
  if (!user) return '/welcome';
  if (user.role === 'admin' || user.role === 'support') return '/staff';
  if (!user.emailVerified) return '/verify';
  if (user.phoneRequired && !user.phoneVerified) return '/verify-phone';
  if (user.role === 'business') {
    if (!user.business) return '/onboarding/business-details';
    if (!user.business.onboardingComplete) return '/onboarding/business-preferences';
    if (user.business.legalStatus === 'not_submitted') return '/legal';
    return '/discover';
  }
  if (!user.creator) return '/onboarding/creator-profile';
  if (user.creator.status === 'draft' || user.creator.status === 'needs_changes') return '/onboarding/creator';
  return '/opportunities';
}

/** Route groups an authenticated user may visit before finishing email verification. */
export function isPublicSegment(first: string | undefined): boolean {
  return first === '(auth)';
}
