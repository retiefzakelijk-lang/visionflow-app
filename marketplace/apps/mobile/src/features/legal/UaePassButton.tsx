import { uaePassFlow } from '@/auth/uaePassFlow';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { api, errorMessage } from '@/api';
import { Button, Text } from '@/components';
import { space } from '@/theme';

/**
 * "Sign in with UAE PASS". Rendered only when the server reports that UAE PASS is configured,
 * so the app never offers a sign-in method that is not live.
 */
export function UaePassButton({ onError }: { onError: (message: string | null) => void }) {
  const cfg = useQuery({
    queryKey: ['uaepass-config'],
    queryFn: () => api.get<{ available: boolean; environment: 'staging' | 'production' | null }>('/v1/auth/uaepass/config'),
    staleTime: 5 * 60_000,
  });
  const [busy, setBusy] = useState(false);
  if (!cfg.data?.available) return null;
  const start = async () => {
    onError(null);
    setBusy(true);
    try {
      const { url, verifier } = await api.post<{ url: string; verifier: string }>('/v1/auth/uaepass/start', { purpose: 'sign_in', channel: 'app' });
      await uaePassFlow.begin(verifier);
      await Linking.openURL(url);
    } catch (e) {
      onError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: space.xs }}>
      <Button label="Sign in with UAE PASS" variant="secondary" onPress={start} loading={busy} testID="uaepass-sign-in" />
      <Text variant="small" muted style={{ textAlign: 'center' }}>
        {cfg.data.environment === 'staging'
          ? 'Test environment: only UAE PASS test accounts work.'
          : 'For accounts that linked UAE PASS under Profile. New here? Create an account first.'}
      </Text>
    </View>
  );
}
