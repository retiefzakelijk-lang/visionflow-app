import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@/auth/AuthProvider';
import { colors } from '@/theme';

/** Deep-link target for creatormarketplace://payout/return (provider-hosted payout onboarding). */
export default function PayoutReturn() {
  const router = useRouter();
  const { status } = useAuth();
  useEffect(() => {
    if (status === 'restoring') return;
    router.replace(status === 'signedIn' ? '/onboarding/payout' : '/sign-in');
  }, [status, router]);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.cream50 }}>
      <ActivityIndicator color={colors.navy900} />
    </View>
  );
}
