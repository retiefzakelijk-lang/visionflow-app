import { useState } from 'react';
import { Share } from 'react-native';
import { Stack } from 'expo-router';
import { api, errorMessage } from '@/api';
import { Banner, Button, Card, Screen, Text, useToast } from '@/components';
import { PasswordField } from '@/features/PasswordField';
import { canRequestExport, exportToShareText } from '@/lib/dataExport';
import { space } from '@/theme';

/** Right of access: a copy of the person's own data. Needs the password again; limited to 3 an hour by the server. */
export default function DownloadData() {
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (busy || !canRequestExport(password)) return;
    setBusy(true);
    setError(null);
    try {
      const data = await api.post<unknown>('/v1/me/data-export', { password });
      const message = exportToShareText(data);
      setPassword('');
      await Share.share({ title: 'My Zinfluence data', message });
      toast('Your data copy is ready.', 'success');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Download my data' }} />
      <Card style={{ gap: space.md }}>
        <Text variant="body">
          Get a copy of the personal data we hold about you: account, profile, social accounts, a deal summary, your messages, accepted terms and support
          tickets.
        </Text>
        <Text variant="small" muted>
          It does not include payment, payout or audit records, ID photos or passwords. The copy contains personal details, so only share it with
          apps you trust. You can ask for it up to 3 times an hour.
        </Text>
        {error ? <Banner tone="danger" body={error} /> : null}
        <PasswordField label="Your password" value={password} onChangeText={setPassword} textContentType="password" autoComplete="current-password" testID="export-password" />
        <Button label="Get my data" onPress={submit} loading={busy} disabled={!canRequestExport(password)} testID="export-submit" />
      </Card>
    </Screen>
  );
}
