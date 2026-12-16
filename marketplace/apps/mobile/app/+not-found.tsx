import { Stack, useRouter } from 'expo-router';
import { SearchX } from 'lucide-react-native';
import { EmptyState, Screen } from '@/components';

export default function NotFound() {
  const router = useRouter();
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Not found' }} />
      <EmptyState icon={SearchX} title="This page doesn't exist" body="The link may be out of date." actionLabel="Go to home" onAction={() => router.replace('/')} />
    </Screen>
  );
}
