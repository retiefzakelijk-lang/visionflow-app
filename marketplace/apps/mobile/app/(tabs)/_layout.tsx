import { Redirect, Tabs } from 'expo-router';
import { Briefcase, Compass, LifeBuoy, LineChart, Sparkles, UserRound, Wallet, type LucideIcon } from 'lucide-react-native';
import { useAuth } from '@/auth/AuthProvider';
import { homeRouteFor } from '@/lib/routing';
import { colors } from '@/theme';

const icon =
  (Icon: LucideIcon) =>
  ({ color, focused }: { color: string; focused: boolean }) => <Icon size={22} color={color} strokeWidth={focused ? 2.2 : 1.8} />;

/**
 * Role-specific bottom navigation (spec §4.1).
 * Business: Discover, Deals, Stats, Help (account under the avatar).
 * Creator: Opportunities, Deals, Earnings, Help, Profile.
 */
export default function TabsLayout() {
  const { user, status } = useAuth();
  if (status === 'signedIn' && user) {
    const home = homeRouteFor(user);
    if (home.startsWith('/onboarding') || home === '/verify' || home === '/staff') return <Redirect href={home as never} />;
  }
  const isBusiness = user?.role !== 'creator';
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.navy900,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border, minHeight: 60 },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        sceneStyle: { backgroundColor: colors.cream50 },
      }}
    >
      <Tabs.Screen name="discover" options={{ title: 'Discover', tabBarIcon: icon(Compass), href: isBusiness ? undefined : null }} />
      <Tabs.Screen name="opportunities" options={{ title: 'Opportunities', tabBarIcon: icon(Sparkles), href: isBusiness ? null : undefined }} />
      <Tabs.Screen name="deals" options={{ title: 'Deals', tabBarIcon: icon(Briefcase) }} />
      <Tabs.Screen name="stats" options={{ title: 'Stats', tabBarIcon: icon(LineChart), href: isBusiness ? undefined : null }} />
      <Tabs.Screen name="earnings" options={{ title: 'Earnings', tabBarIcon: icon(Wallet), href: isBusiness ? null : undefined }} />
      <Tabs.Screen name="help" options={{ title: 'Help', tabBarIcon: icon(LifeBuoy) }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: icon(UserRound), href: isBusiness ? null : undefined }} />
    </Tabs>
  );
}
