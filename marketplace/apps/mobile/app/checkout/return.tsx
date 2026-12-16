import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '@/auth/AuthProvider';
import { Text } from '@/components';
import { colors, space } from '@/theme';

/**
 * Deep-link target for creatormarketplace://checkout/return?dealId=…&paymentId=…
 * It only hands over to the checkout screen, which asks the SERVER for the payment status.
 */
export default function CheckoutReturn() {
  const { dealId, paymentId } = useLocalSearchParams<{ dealId?: string; paymentId?: string }>();
  const router = useRouter();
  const { status } = useAuth();
  useEffect(() => {
    if (status === 'restoring') return;
    if (status === 'signedOut') {
      router.replace('/sign-in');
      return;
    }
    if (dealId) router.replace({ pathname: '/deal/[id]/checkout', params: { id: dealId, paymentId: paymentId ?? '' } });
    else router.replace('/deals');
  }, [status, dealId, paymentId, router]);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, backgroundColor: colors.cream50 }}>
      <ActivityIndicator color={colors.navy900} />
      <Text muted>Confirming your payment…</Text>
    </View>
  );
}
