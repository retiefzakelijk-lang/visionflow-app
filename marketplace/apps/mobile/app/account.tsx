import { Stack } from 'expo-router';
import { Screen } from '@/components';
import { AccountScreen } from '@/features/AccountScreen';

export default function Account() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Account' }} />
      <AccountScreen />
    </Screen>
  );
}
