import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import type { MeUser, PhoneVerifyStatusDTO } from '@cm/shared';
import { api, ApiError, errorMessage } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { Banner, Button, Field, Screen, Segmented, Text } from '@/components';
import { CodeInput } from '@/features/CodeInput';
import { PasswordField } from '@/features/PasswordField';
import { homeRouteFor } from '@/lib/routing';
import { colors, space } from '@/theme';

type Channel = 'sms' | 'whatsapp';

export default function VerifyPhone() {
  const router = useRouter();
  const { user, setUser, signOut } = useAuth();
  const [channel, setChannel] = useState<Channel>('sms');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [editing, setEditing] = useState(!user?.phone);
  const [number, setNumber] = useState('');
  const [password, setPassword] = useState('');
  // Replacing a number that is already verified needs the password (the server enforces this too).
  const needsPassword = Boolean(user?.phoneVerified);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const send = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const r = await api.post<PhoneVerifyStatusDTO & { alreadyVerified?: boolean }>('/v1/auth/phone/send', { channel });
      if (r.alreadyVerified) {
        const me = await api.get<MeUser>('/v1/me');
        setUser(me);
        router.replace(homeRouteFor(me) as never);
        return;
      }
      setSentTo(r.phone);
      setCooldown(r.cooldownSeconds ?? 60);
    } catch (err) {
      const wait = err instanceof ApiError ? (err.details as { retryAfterSeconds?: number } | undefined)?.retryAfterSeconds : undefined;
      if (wait) setCooldown(wait);
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const saveNumber = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const me = await api.put<MeUser>('/v1/me/phone', { phoneCountryCode: '+971', phoneNumber: number, ...(needsPassword ? { currentPassword: password } : {}) });
      setUser(me);
      setEditing(false);
      setSentTo(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const verify = async (value = code) => {
    if (!/^\d{6}$/.test(value)) return setError('Enter the 6-digit code');
    setBusy(true);
    setError(undefined);
    try {
      const me = await api.post<MeUser>('/v1/auth/verify', { channel: 'phone', code: value });
      setUser(me);
      router.replace(homeRouteFor(me) as never);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen footer={sentTo && !editing ? <Button label="Verify mobile number" onPress={() => verify()} loading={busy} disabled={code.length !== 6} /> : undefined}>
      <View style={{ gap: space.xs }}>
        <Text variant="display" accessibilityRole="header">
          Verify your mobile number
        </Text>
        <Text muted>We check every account. Choose where we send a 6-digit code to {user?.phone ? <Text variant="bodyStrong">{user.phone}</Text> : 'your number'}.</Text>
      </View>
      {error && !sentTo ? <Banner tone="danger" body={error} /> : null}
      {editing ? (
        <View style={{ gap: space.md }}>
          <Field label="UAE mobile number" value={number} onChangeText={(t) => setNumber(t.replace(/\D/g, ''))} keyboardType="number-pad" hint="Without the +971 code, for example 501234567." />
          {needsPassword ? <PasswordField label="Your password" value={password} onChangeText={setPassword} textContentType="password" autoComplete="current-password" hint="Needed to change a verified number." /> : null}
          {error ? <Banner tone="danger" body={error} /> : null}
          <Button label="Save number" onPress={saveNumber} loading={busy} disabled={number.length < 6 || (needsPassword && !password)} />
        </View>
      ) : (
        <>
          <Segmented
            value={channel}
            onChange={(v: Channel) => setChannel(v)}
            options={[
              { value: 'sms', label: 'Text message' },
              { value: 'whatsapp', label: 'WhatsApp' },
            ]}
          />
          {sentTo ? (
            <>
              <Banner tone="success" body={`Code sent by ${channel === 'sms' ? 'text message' : 'WhatsApp'} to ${sentTo}. It expires in 10 minutes.`} />
              <CodeInput
                value={code}
                autoFocus
                error={error}
                onChange={(v) => {
                  setCode(v);
                  setError(undefined);
                  if (v.length === 6) void verify(v);
                }}
              />
            </>
          ) : null}
          <Button variant={sentTo ? 'secondary' : 'primary'} label={cooldown > 0 ? `Send again in ${cooldown}s` : sentTo ? 'Send a new code' : 'Send code'} disabled={cooldown > 0} loading={busy && !sentTo} onPress={send} />
          <Text variant="small" muted align="center">
            Wrong number?{' '}
            <Text variant="smallStrong" color={colors.navy800} accessibilityRole="link" onPress={() => setEditing(true)}>
              Change it
            </Text>
            {'  '}
            <Text variant="smallStrong" color={colors.navy800} accessibilityRole="link" onPress={signOut}>
              Sign out
            </Text>
          </Text>
        </>
      )}
    </Screen>
  );
}
