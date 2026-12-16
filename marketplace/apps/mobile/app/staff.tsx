import { Stack } from 'expo-router';
import { MonitorSmartphone } from 'lucide-react-native';
import { Button, EmptyState, Screen } from '@/components';
import { useAuth } from '@/auth/AuthProvider';

export default function StaffNotice() {
  const { signOut } = useAuth();
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Staff account', headerBackVisible: false }} />
      <EmptyState
        icon={MonitorSmartphone}
        title="Use the admin console"
        body="Staff accounts sign in to the admin web console. The mobile app is for businesses and creators."
      />
      <Button label="Sign out" variant="secondary" onPress={signOut} />
    </Screen>
  );
}
