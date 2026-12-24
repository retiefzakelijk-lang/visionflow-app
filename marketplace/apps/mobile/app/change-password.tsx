import { useState } from 'react';
import { Stack, useRouter } from 'expo-router';
import { changePasswordSchema } from '@cm/shared';
import { api, errorMessage } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { tokenStore } from '@/auth/tokenStore';
import { Banner, Button, Card, Screen, Text, useToast } from '@/components';
import { PasswordField } from '@/features/PasswordField';
import { space } from '@/theme';
import type { AuthSession } from '@cm/shared';

/** Change the password while signed in. Other devices are signed out; this one stays signed in. */
export default function ChangePassword() {
  const router = useRouter();
  const toast = useToast();
  const { acceptSession } = useAuth();
  const [currentPassword, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (busy) return;
    const body = { currentPassword, password, confirmPassword, refreshToken: tokenStore.get().refreshToken ?? undefined };
    const parsed = changePasswordSchema.safeParse(body);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the details and try again.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const session = await api.post<AuthSession>('/v1/me/password', parsed.data);
      await acceptSession(session);
      toast('Password changed. Other devices were signed out.', 'success');
      router.back();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Change password' }} />
      <Card style={{ gap: space.md }}>
        <Text variant="body">Use at least 15 characters. A few words with a number between them works well. Changing it signs you out on every other device.</Text>
        {error ? <Banner tone="danger" body={error} /> : null}
        <PasswordField label="Current password" value={currentPassword} onChangeText={setCurrent} textContentType="password" autoComplete="current-password" testID="cp-current" />
        <PasswordField label="New password" value={password} onChangeText={setPassword} textContentType="newPassword" autoComplete="new-password" testID="cp-new" />
        <PasswordField label="Repeat new password" value={confirmPassword} onChangeText={setConfirm} textContentType="newPassword" autoComplete="new-password" testID="cp-confirm" />
        <Button label="Change password" onPress={submit} loading={busy} disabled={!currentPassword || !password} testID="cp-submit" />
      </Card>
    </Screen>
  );
}
