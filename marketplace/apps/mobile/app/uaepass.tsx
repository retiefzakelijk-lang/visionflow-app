import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import type { AuthSession } from '@cm/shared';
import { api, errorMessage } from '@/api';
import { qk } from '@/api/queries';
import { useAuth } from '@/auth/AuthProvider';
import { uaePassFlow } from '@/auth/uaePassFlow';
import { Banner, Button, LoadingState, Screen, Text } from '@/components';
import { homeRouteFor } from '@/lib/routing';
import { space } from '@/theme';

const MESSAGES: Record<string, string> = {
  UAEPASS_NOT_LINKED: 'No account is linked to this UAE PASS yet. Log in with your email, then link UAE PASS under Profile.',
  UAEPASS_ALREADY_LINKED: 'This UAE PASS account is already linked to a different account.',
  UAEPASS_CANCELLED: 'UAE PASS sign-in was cancelled.',
  UAEPASS_STATE_INVALID: 'This sign-in attempt expired. Start again.',
  UAEPASS_FAILED: 'UAE PASS could not confirm the sign-in. Try again.',
  UAEPASS_NOT_AVAILABLE: 'UAE PASS sign-in is not available yet.',
  UAEPASS_NOT_ALLOWED: 'This account cannot use UAE PASS sign-in.',
  ACCOUNT_SUSPENDED: 'This account is suspended. Contact support for help.',
};

/**
 * Landing screen for the redirect back from UAE PASS (creatormarketplace://uaepass?ticket=…).
 * The ticket is exchanged with the server; nothing in the link itself is trusted as a sign-in.
 */
export default function UaePassReturn() {
  const router = useRouter();
  const qc = useQueryClient();
  const { acceptSession, user } = useAuth();
  const params = useLocalSearchParams<{ ticket?: string; purpose?: string; error?: string }>();
  const [error, setError] = useState<string | null>(params.error ? MESSAGES[params.error] ?? 'UAE PASS sign-in did not complete.' : null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current || error || !params.ticket) return;
    started.current = true;
    (async () => {
      try {
        // Only a flow this device started can be finished here.
        const verifier = await uaePassFlow.take();
        if (!verifier) {
          setError('This sign-in was not started on this device. Start again from the app.');
          return;
        }
        const res = await api.post<{ session: AuthSession | null; linked: boolean }>('/v1/auth/uaepass/complete', { ticket: params.ticket, verifier });
        if (res.session) {
          const me = await acceptSession(res.session);
          router.replace(homeRouteFor(me));
        } else {
          void qc.invalidateQueries({ queryKey: qk.legal });
          router.replace('/legal');
        }
      } catch (e) {
        setError(errorMessage(e));
      }
    })();
  }, [acceptSession, error, params.ticket, qc, router]);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'UAE PASS' }} />
      {error ? (
        <View style={{ gap: space.lg }}>
          <Banner tone="danger" title="UAE PASS" body={error} />
          <Button label={user ? 'Back to verification' : 'Back to log in'} onPress={() => router.replace(user ? '/legal' : '/sign-in')} />
        </View>
      ) : params.ticket ? (
        <View style={{ gap: space.md }}>
          <Text muted>Finishing with UAE PASS…</Text>
          <LoadingState rows={2} />
        </View>
      ) : (
        <Banner tone="warning" body="This link is missing its sign-in details. Start again from the log in screen." />
      )}
    </Screen>
  );
}
