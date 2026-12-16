import { useCallback, useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { Stack, useFocusEffect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useQueryClient } from '@tanstack/react-query';
import { ExternalLink, ShieldCheck, Wallet } from 'lucide-react-native';
import type { PayoutAccountStatus } from '@cm/shared';
import { ApiError, api, errorMessage } from '@/api';
import { PAYOUT_RETURN_URL } from '@/api/config';
import { qk, useConfig } from '@/api/queries';
import { useAuth } from '@/auth/AuthProvider';
import { Banner, Button, Card, Row, SandboxBanner, Screen, StatusChip, Text } from '@/components';
import { colors, space, type Tone } from '@/theme';

const STATUS: Record<PayoutAccountStatus, { label: string; tone: Tone; body: string }> = {
  not_started: { label: 'Not set up', tone: 'warning', body: 'Connect a payout account with our payment partner so you can be paid for completed deals.' },
  pending: { label: 'In progress', tone: 'warning', body: 'Your details are with our payment partner. If you left setup early, continue where you stopped.' },
  enabled: { label: 'Ready', tone: 'success', body: 'Your payout account is ready. Completed deals are paid out to it.' },
  restricted: { label: 'Action needed', tone: 'danger', body: 'Our payment partner needs more information before payouts can be sent.' },
  not_available: { label: 'Not available yet', tone: 'neutral', body: 'Payout setup is not available yet. Payouts cannot be activated until setup is complete.' },
};

export default function PayoutSetup() {
  const qc = useQueryClient();
  const { user, refreshUser } = useAuth();
  const config = useConfig();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const status: PayoutAccountStatus = unavailable ? 'not_available' : (user?.creator?.payoutStatus ?? 'not_started');
  const s = STATUS[status];

  const refresh = useCallback(async () => {
    await refreshUser();
    void qc.invalidateQueries({ queryKey: qk.earnings });
    void qc.invalidateQueries({ queryKey: qk.myCreator });
  }, [qc, refreshUser]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );
  useEffect(() => setError(null), [status]);

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const { url } = await api.post<{ url: string; mode: string }>('/v1/creator/payout-onboarding');
      if (Platform.OS === 'web') await WebBrowser.openBrowserAsync(url);
      else await WebBrowser.openAuthSessionAsync(url, PAYOUT_RETURN_URL);
      await refresh();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'PAYOUTS_NOT_AVAILABLE') setUnavailable(true);
      else setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      footer={
        status === 'enabled' || status === 'not_available' ? (
          <Button label="Check status again" variant="secondary" onPress={refresh} />
        ) : (
          <Button label={status === 'not_started' ? 'Set up payouts' : 'Continue setup'} icon={ExternalLink} onPress={start} loading={busy} />
        )
      }
    >
      <Stack.Screen options={{ title: 'Payouts' }} />
      <View style={{ gap: space.lg }}>
        {config.data?.paymentMode === 'sandbox' ? <SandboxBanner /> : null}
        <Card>
          <View style={{ gap: space.md }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Row gap={space.sm}>
                <Wallet size={20} color={colors.navy800} />
                <Text variant="heading">Payout account</Text>
              </Row>
              <StatusChip label={s.label} tone={s.tone} />
            </Row>
            <Text muted>{s.body}</Text>
          </View>
        </Card>
        {error ? <Banner tone="danger" body={error} /> : null}
        <View style={{ gap: space.sm }}>
          <Row gap={space.sm}>
            <ShieldCheck size={18} color={colors.success} />
            <Text variant="bodyStrong">How it works</Text>
          </Row>
          <Text variant="small" muted>
            Setup opens our payment partner's secure page. Your bank details go to them directly and are never stored in this app.
          </Text>
          <Text variant="small" muted>
            When a business approves your content and the post is confirmed live, your payout for that deal is released to this account.
          </Text>
        </View>
      </View>
    </Screen>
  );
}
