import { View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { CheckCircle2 } from 'lucide-react-native';
import { useAuth } from '@/auth/AuthProvider';
import { Banner, Button, Screen, Text } from '@/components';
import { colors, space } from '@/theme';

export default function BusinessComplete() {
  const router = useRouter();
  const { user } = useAuth();
  const pending = user?.business?.status === 'pending_review';
  return (
    <Screen
      footer={
        <View style={{ gap: space.sm }}>
          <Button label="Add trade licence details" onPress={() => router.push('/legal')} testID="business-legal" />
          <Button label="Do this later" variant="secondary" onPress={() => router.replace('/discover')} />
        </View>
      }
    >
      <Stack.Screen options={{ title: '', headerBackVisible: false }} />
      <View style={{ gap: space.lg, alignItems: 'flex-start', paddingTop: space.xxl }}>
        <CheckCircle2 size={48} color={colors.success} />
        <Text variant="display">You're set up</Text>
        <Text muted>Browse creators, compare their packages and send an offer. You only pay once a creator accepts.</Text>
        <Banner
          tone="info"
          title="One more step before your first payment"
          body="UAE businesses need a valid trade licence. Add your licence number, a copy of the licence and the authorised signatory. Our team checks it, usually within one working day."
        />
        {pending ? <Banner tone="info" body="We're reviewing your business details. You can browse and prepare offers in the meantime." /> : null}
      </View>
    </Screen>
  );
}
