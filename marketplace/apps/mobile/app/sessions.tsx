import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import type { AuthSession, SessionDTO } from '@cm/shared';
import { api, errorMessage } from '@/api';
import { tokenStore } from '@/auth/tokenStore';
import { Banner, Button, Card, EmptyState, ErrorState, LoadingState, Row, Screen, StatusChip, Text, useConfirm, useToast } from '@/components';
import { relativeTime } from '@/lib/format';
import { space } from '@/theme';

/** Devices signed in to this account, with a way to sign any of them out. */
export default function Sessions() {
  const toast = useToast();
  const confirm = useConfirm();
  const [items, setItems] = useState<SessionDTO[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setItems(await api.post<SessionDTO[]>('/v1/me/sessions/list', { refreshToken: tokenStore.get().refreshToken ?? undefined }));
    } catch (e) {
      setError(e);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const signOutOne = async (s: SessionDTO) => {
    const ok = await confirm({ title: 'Sign out this device?', body: `${s.device} will need your email and password to sign in again.`, confirmLabel: 'Sign out device', destructive: true });
    if (!ok) return;
    setBusy(s.id);
    try {
      await api.del(`/v1/me/sessions/${s.id}`);
      toast('Device signed out', 'success');
      await load();
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  const signOutOthers = async () => {
    const refreshToken = tokenStore.get().refreshToken;
    if (!refreshToken) return;
    const ok = await confirm({ title: 'Sign out all other devices?', body: 'This device stays signed in. Every other device needs your password again.', confirmLabel: 'Sign them out', destructive: true });
    if (!ok) return;
    setBusy('others');
    try {
      const out = await api.post<{ revoked: number; session: AuthSession }>('/v1/me/sessions/revoke-others', { refreshToken });
      await tokenStore.set(out.session);
      toast(out.revoked === 1 ? '1 device signed out' : `${out.revoked} devices signed out`, 'success');
      await load();
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  const others = (items ?? []).filter((s) => !s.current);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Signed-in devices' }} />
      {error ? (
        <ErrorState error={error} onRetry={load} />
      ) : !items ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState title="No signed-in devices" body="Nothing to show right now." />
      ) : (
        <View style={{ gap: space.md }}>
          <Banner tone="info" body="If you see a device you do not recognise, sign it out and change your password." />
          {items.map((s) => (
            <Card key={s.id} style={{ gap: space.sm }}>
              <Row gap={space.md} style={{ justifyContent: 'space-between' }}>
                <Text variant="bodyStrong" style={{ flex: 1 }}>
                  {s.device}
                </Text>
                {s.current ? <StatusChip label="This device" tone="success" /> : null}
              </Row>
              <Text variant="small" muted>
                Last active {relativeTime(s.lastActiveAt)}
              </Text>
              {!s.current ? (
                <Button label={`Sign out ${s.device}`} variant="secondary" onPress={() => signOutOne(s)} loading={busy === s.id} />
              ) : null}
            </Card>
          ))}
          {others.length > 0 ? <Button label="Sign out all other devices" variant="destructive" onPress={signOutOthers} loading={busy === 'others'} /> : null}
        </View>
      )}
    </Screen>
  );
}
