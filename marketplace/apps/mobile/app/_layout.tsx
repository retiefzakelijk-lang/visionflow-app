import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Stack, useRootNavigationState, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from '@/auth/AuthProvider';
import { ConfirmProvider, ToastProvider } from '@/components';
import { queryClient } from '@/lib/queryClient';
import { homeRouteFor } from '@/lib/routing';
import { colors } from '@/theme';

/** Keeps the user on screens their session allows (signed out -> auth stack; unverified -> verify). */
function AuthGate() {
  const { status, user } = useAuth();
  const segments = useSegments() as string[];
  const router = useRouter();
  const navReady = !!useRootNavigationState()?.key;

  useEffect(() => {
    if (!navReady || status === 'restoring') return;
    const first = segments[0];
    const inAuth = first === '(auth)';
    if (status === 'signedOut' || !user) {
      if (!inAuth && first !== 'checkout' && first !== 'payout') router.replace('/welcome');
      return;
    }
    if (!user.emailVerified && user.role !== 'admin' && user.role !== 'support') {
      if (segments[1] !== 'verify') router.replace('/verify');
      return;
    }
    if (user.phoneRequired && !user.phoneVerified && user.role !== 'admin' && user.role !== 'support') {
      if (segments[1] !== 'verify-phone') router.replace('/verify-phone');
      return;
    }
    if (inAuth || first === undefined) router.replace(homeRouteFor(user) as never);
  }, [navReady, status, user, segments, router]);

  if (status !== 'restoring') return null;
  return (
    <View style={styles.splash} accessibilityLabel="Loading your account">
      <ActivityIndicator color={colors.navy900} />
    </View>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <ToastProvider>
              <ConfirmProvider>
                <StatusBar style="dark" />
                <Stack
                  screenOptions={{
                    headerStyle: { backgroundColor: colors.cream50 },
                    headerShadowVisible: false,
                    headerTintColor: colors.navy900,
                    headerTitleStyle: { fontWeight: '600', fontSize: 17, color: colors.textPrimary },
                    headerBackButtonDisplayMode: 'minimal',
                    contentStyle: { backgroundColor: colors.cream50 },
                  }}
                >
                  <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                  <Stack.Screen name="(auth)" options={{ headerShown: false }} />
                </Stack>
                <AuthGate />
              </ConfirmProvider>
            </ToastProvider>
          </AuthProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  splash: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.cream50, alignItems: 'center', justifyContent: 'center' },
});
