import { useState } from 'react';
import { Stack } from 'expo-router';
import { api, errorMessage } from '@/api';
import { Banner, Button, Card, Field, Screen, Text } from '@/components';
import { PasswordField } from '@/features/PasswordField';
import { useAuth } from '@/auth/AuthProvider';
import { space } from '@/theme';

/** Self service account deletion. Personal details go right away; payment records stay as the law requires. */
export default function DeleteAccount() {
  const { signOut } = useAuth();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = confirm.trim() === 'DELETE' && password.length > 0;

  const submit = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.post('/v1/me/delete-account', { password, confirm: confirm.trim() });
      await signOut();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Delete account' }} />
      <Card style={{ gap: space.md }}>
        <Text variant="bodyStrong">What happens</Text>
        <Text variant="body">
          Your name, email, phone number, profile, linked social accounts and ID photos are deleted or made anonymous right away. You are signed out
          everywhere. This cannot be undone.
        </Text>
        <Text variant="body">
          Payment, payout and deal records are kept without your personal details, because the law requires it. You cannot delete your account while a
          deal or payout is still in progress.
        </Text>
        {error ? <Banner tone="danger" body={error} /> : null}
        <PasswordField label="Your password" value={password} onChangeText={setPassword} textContentType="password" autoComplete="current-password" testID="delete-password" />
        <Field label="Type DELETE to confirm" value={confirm} onChangeText={setConfirm} autoCapitalize="characters" autoCorrect={false} testID="delete-confirm" />
        <Button label="Delete my account" variant="destructive" onPress={submit} loading={busy} disabled={!ready} testID="delete-submit" />
      </Card>
    </Screen>
  );
}
