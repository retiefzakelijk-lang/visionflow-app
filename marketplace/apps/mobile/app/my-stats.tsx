import { Stack } from 'expo-router';
import { Screen } from '@/components';
import { StatsView } from '@/features/StatsView';

export default function CreatorStats() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'My stats' }} />
      <StatsView role="creator" />
    </Screen>
  );
}
