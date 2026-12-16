import { useRouter } from 'expo-router';
import { Clock, Wallet } from 'lucide-react-native';
import { useAuth } from '@/auth/AuthProvider';
import { Banner, Button } from '@/components';
import { space } from '@/theme';

/** Profile review and payout setup notices for creators. */
export function CreatorStatusBanners() {
  const { user } = useAuth();
  const router = useRouter();
  const c = user?.creator;
  if (!c) return null;
  return (
    <>
      {c.status === 'pending_review' ? (
        <Banner
          tone="warning"
          icon={Clock}
          title="Your profile is under review"
          body="Our team checks every creator profile before businesses can send offers. You'll be notified when the review is complete."
        />
      ) : null}
      {c.status === 'needs_changes' ? (
        <Banner tone="danger" title="Your profile needs changes" body="Update your profile and submit it again.">
          <Button label="Update profile" size="sm" variant="secondary" style={{ alignSelf: 'flex-start', marginTop: space.sm }} onPress={() => router.push('/onboarding/creator')} />
        </Banner>
      ) : null}
      {c.status === 'active' && c.payoutStatus !== 'enabled' ? (
        <Banner tone="info" icon={Wallet} title="Set up payouts" body="Payouts can't be sent until payout setup is complete with our payment partner.">
          <Button label="Set up payouts" size="sm" variant="secondary" style={{ alignSelf: 'flex-start', marginTop: space.sm }} onPress={() => router.push('/onboarding/payout')} />
        </Banner>
      ) : null}
    </>
  );
}
