import { useEffect } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text as RNText, View } from 'react-native';
import { Stack, useRootNavigationState, useRouter, useSegments, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from '@/auth/AuthProvider';
import { ConfirmProvider, ToastProvider } from '@/components';
import * as Notifications from 'expo-notifications';
import { registerForPush } from '@/lib/push';
import { queryClient } from '@/lib/queryClient';
import { installGlobalErrorReporting, reportCrash } from '@/lib/report';
import { homeRouteFor } from '@/lib/routing';
import { colors } from '@/theme';

installGlobalErrorReporting();

/** Shown when a screen crashes. The crash is reported (without personal details) and the user can try again. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    reportCrash(error, 'screen');
  }, [error]);
  return (
    <View style={styles.splash} accessibilityRole="alert">
      <RNText style={{ fontSize: 18, fontWeight: '600', color: colors.textPrimary, marginBottom: 8 }}>Something went wrong</RNText>
      <RNText style={{ fontSize: 15, color: colors.textSecondary, textAlign: 'center', marginBottom: 16, paddingHorizontal: 32 }}>
        We have been told about it. Please try again.
      </RNText>
      <Pressable accessibilityRole="button" onPress={retry} style={{ backgroundColor: colors.navy900, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12 }}>
        <RNText style={{ color: colors.textInverse, fontWeight: '600' }}>Try again</RNText>
      </Pressable>
    </View>
  );
}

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

  // Once signed in and verified, register this phone for push messages (does nothing on web or without a project id).
  const userId = user?.id;
  const verified = !!user?.emailVerified;
  useEffect(() => {
    if (status === 'signedIn' && userId && verified) void registerForPush();
  }, [status, userId, verified]);

  // Tapping a push opens the deal it is about, or the notifications list.
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const data = r.notification.request.content.data as { dealId?: string | null } | undefined;
      router.push((data?.dealId ? `/deal/${data.dealId}` : '/notifications') as never);
    });
    return () => sub.remove();
  }, [router]);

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
