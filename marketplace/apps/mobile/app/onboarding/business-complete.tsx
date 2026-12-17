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
        <Button label="Upload trade licence" onPress={() => router.push('/legal')} testID="business-legal" />
      }
    >
      <Stack.Screen options={{ title: '', headerBackVisible: false }} />
      <View style={{ gap: space.lg, alignItems: 'flex-start', paddingTop: space.xxl }}>
        <CheckCircle2 size={48} color={colors.success} />
        <Text variant="display">You're set up</Text>
        <Text muted>Next, verify your business. After that you can browse creators and send offers. You only pay once a creator accepts.</Text>
        <Banner
          tone="info"
          title="Required: verify your business"
          body="Upload your valid trade licence, add the licence number and the authorised signatory. You cannot send offers until this is submitted, and you cannot pay until our team has verified it."
        />
        {pending ? <Banner tone="info" body="We're reviewing your business details. You can browse and prepare offers in the meantime." /> : null}
      </View>
    </Screen>
  );
}
