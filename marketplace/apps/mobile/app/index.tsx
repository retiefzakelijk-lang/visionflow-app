import { Redirect } from 'expo-router';
import { View } from 'react-native';
import { useAuth } from '@/auth/AuthProvider';
import { homeRouteFor } from '@/lib/routing';
import { colors } from '@/theme';

export default function Index() {
  const { status, user } = useAuth();
  if (status === 'restoring') return <View style={{ flex: 1, backgroundColor: colors.cream50 }} />;
  return <Redirect href={homeRouteFor(user) as never} />;
}
