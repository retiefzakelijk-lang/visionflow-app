import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import type { MeUser } from '@cm/shared';
import { api, ApiError, errorMessage } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { Banner, Button, Screen, Text } from '@/components';
import { CodeInput } from '@/features/CodeInput';
import { homeRouteFor } from '@/lib/routing';
import { colors, space } from '@/theme';

const COOLDOWN = 60;

export default function Verify() {
  const router = useRouter();
  const { user, setUser, signOut } = useAuth();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  // Registration just sent a code, so start in cooldown.
  const [cooldown, setCooldown] = useState(COOLDOWN);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const submit = async (value = code) => {
    if (!/^\d{6}$/.test(value)) {
      setError('Enter the 6-digit code');
      return;
    }
    setSubmitting(true);
    setError(undefined);
    try {
      const me = await api.post<MeUser>('/v1/auth/verify', { channel: 'email', code: value });
      setUser(me);
      router.replace(homeRouteFor(me) as never);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const resend = async () => {
    setResending(true);
    setNotice(null);
    setError(undefined);
    try {
      const r = await api.post<{ sent: boolean; cooldownSeconds?: number; alreadyVerified?: boolean }>('/v1/auth/verify/resend');
      if (r.alreadyVerified) {
        const me = await api.get<MeUser>('/v1/me');
        setUser(me);
        router.replace(homeRouteFor(me) as never);
        return;
      }
      setNotice('We sent a new code. It expires in 10 minutes.');
      setCooldown(r.cooldownSeconds ?? COOLDOWN);
    } catch (err) {
      const wait = err instanceof ApiError ? (err.details as { retryAfterSeconds?: number } | undefined)?.retryAfterSeconds : undefined;
      if (wait) setCooldown(wait);
      setError(errorMessage(err));
    } finally {
      setResending(false);
    }
  };

  return (
    <Screen footer={<Button label="Verify email" onPress={() => submit()} loading={submitting} disabled={code.length !== 6} />}>
      <View style={{ gap: space.xs }}>
        <Text variant="display" accessibilityRole="header">
          Check your email
        </Text>
        <Text muted>
          Enter the 6-digit code we sent to <Text variant="bodyStrong">{user?.email ?? 'your email'}</Text>. The code expires in 10 minutes.
        </Text>
      </View>
      {notice ? <Banner tone="success" body={notice} /> : null}
      <CodeInput
        value={code}
        autoFocus
        error={error}
        onChange={(v) => {
          setCode(v);
          setError(undefined);
          if (v.length === 6) void submit(v);
        }}
      />
      <Button
        variant="secondary"
        label={cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
        disabled={cooldown > 0}
        loading={resending}
        onPress={resend}
      />
      <Text variant="small" muted align="center">
        Wrong account?{' '}
        <Text variant="smallStrong" color={colors.navy800} accessibilityRole="link" onPress={signOut}>
          Sign out
        </Text>
      </Text>
    </Screen>
  );
}
