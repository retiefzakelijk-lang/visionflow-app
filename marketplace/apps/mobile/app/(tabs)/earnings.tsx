import { ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowRight, LineChart, Wallet } from 'lucide-react-native';
import { formatAED, type EarningsDTO } from '@cm/shared';
import { useEarnings } from '@/api/queries';
import { Banner, Button, Card, ChevronForward, EmptyState, ErrorState, ListRow, LoadingState, Row, StatusChip, Text } from '@/components';
import { TabHeader } from '@/features/TabHeader';
import { formatDate } from '@/lib/format';
import { colors, radius, screenPadding, space } from '@/theme';

type Tx = EarningsDTO['transactions'][number];

const PAYOUT_ACCOUNT: Record<EarningsDTO['payoutAccountStatus'], string> = {
  not_started: 'Not set up',
  not_available: 'Not available yet',
  pending: 'Setup in progress',
  enabled: 'Ready',
  restricted: 'Action needed',
};

/** One short line that says where the money is. */
function where(t: Tx): { text: string; color: string } {
  if (t.canCashOut) return { text: 'Ready to cash out', color: colors.success };
  if (t.status === 'paid') return { text: 'Paid to your bank', color: colors.success };
  if (t.status === 'payout_processing') return { text: 'On its way to your bank', color: colors.info };
  if (t.status === 'failed') return { text: 'Payout failed', color: colors.danger };
  if (t.status === 'on_hold') return { text: 'On hold', color: colors.danger };
  if (t.status === 'payout_pending') return { text: t.availableAt ? `Cash out from ${formatDate(t.availableAt)}` : 'Approved', color: colors.warning };
  if (t.status === 'awaiting_payment') return { text: 'Waiting for the business to pay', color: colors.textSecondary };
  return { text: 'Work in progress', color: colors.textSecondary };
}

function Step({ label, amount, active }: { label: string; amount: number; active?: boolean }) {
  return (
    <View style={{ flex: 1, gap: 2 }} accessible accessibilityLabel={`${label}: ${formatAED(amount)}`}>
      <Text variant="bodyStrong" color={active ? colors.navy900 : colors.textPrimary} numberOfLines={1} adjustsFontSizeToFit>
        {formatAED(amount, { compact: true })}
      </Text>
      <Text variant="caption" muted numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

function TxRow({ t, first, onOpen }: { t: Tx; first: boolean; onOpen: () => void }) {
  const w = where(t);
  return (
    <View style={[styles.tx, !first && { borderTopWidth: 1, borderTopColor: colors.border }]}>
      <Row gap={space.md}>
        <View style={[styles.dot, { backgroundColor: w.color }]} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {t.businessName}
          </Text>
          <Text variant="small" color={w.color}>
            {w.text}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <Text variant="bodyStrong">{formatAED(t.netPayout)}</Text>
          <Text variant="caption" muted>
            {t.dealReference}
          </Text>
        </View>
      </Row>
      <Row gap={space.sm} style={{ justifyContent: 'space-between' }}>
        <Text variant="caption" muted style={{ flex: 1 }}>
          {t.platformFee ? `${formatAED(t.grossAmount)} price, ${formatAED(t.platformFee)} fee included` : `${formatAED(t.grossAmount)} price, no fee`}
        </Text>
        {t.canCashOut ? (
          <Button label="Cash out" size="sm" onPress={onOpen} testID={`cash-out-${t.dealReference}`} />
        ) : (
          <Button label="Details" variant="ghost" size="sm" onPress={onOpen} trailing={<ChevronForward color={colors.navy900} />} />
        )}
      </Row>
    </View>
  );
}

export default function Earnings() {
  const router = useRouter();
  const q = useEarnings();
  const e = q.data;
  // Most useful first: money you can take out now, then problems, then what is coming, then history.
  const order = (t: Tx) => (t.canCashOut ? 0 : t.status === 'failed' || t.status === 'on_hold' ? 1 : t.status === 'payout_pending' ? 2 : t.status === 'payout_processing' ? 3 : t.status === 'paid' ? 5 : 4);
  const txs = e ? [...e.transactions].sort((a, b) => order(a) - order(b)) : [];
  const ready = txs.filter((t) => t.canCashOut);
  const accountOk = e?.payoutAccountStatus === 'enabled';

  return (
    <View style={{ flex: 1, backgroundColor: colors.cream50 }}>
      <TabHeader title="Wallet" subtitle="What you have earned and where it is" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: screenPadding, paddingBottom: space.xxxl, gap: space.lg }}>
        {q.isLoading ? (
          <LoadingState rows={3} />
        ) : q.isError || !e ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        ) : (
          <>
            <View style={styles.hero}>
              <Text variant="caption" color="#C9D3DD" style={{ textTransform: 'uppercase', letterSpacing: 0.6 }}>
                {e.creatorCashOutEnabled ? 'Ready to cash out' : 'Paid to you so far'}
              </Text>
              <Text variant="display" color={colors.textInverse} testID="earnings-available">
                {formatAED(e.creatorCashOutEnabled ? e.availableAmount : e.paidAmount)}
              </Text>
              {e.creatorCashOutEnabled && ready.length ? (
                <Button
                  label={ready.length === 1 ? 'Cash out to my bank' : `Cash out (${ready.length} deals)`}
                  variant="accent"
                  onPress={() => router.push(`/deal/${ready[0]!.dealId}`)}
                  style={{ marginTop: space.sm }}
                  testID="cash-out-hero"
                />
              ) : (
                <Text variant="small" color="#C9D3DD">
                  {e.creatorCashOutEnabled ? 'Money shows here the day after a business approves your work.' : 'Our payment partner sends each payout after the release checks.'}
                </Text>
              )}
            </View>

            <Card>
              <Row gap={space.sm} style={{ alignItems: 'center' }}>
                <Step label="Coming" amount={e.pendingAmount + e.onHoldAmount} />
                <ArrowRight size={16} color={colors.borderStrong} />
                <Step label="On its way" amount={e.processingAmount} />
                <ArrowRight size={16} color={colors.borderStrong} />
                <Step label="Paid" amount={e.paidAmount} active />
              </Row>
              <Text variant="caption" muted style={{ marginTop: space.md }}>
                All amounts are what you receive, after the platform fee.
                {!e.walletSupported ? ' Our payment partner holds each payment until it is paid to your bank account.' : ''}
              </Text>
            </Card>

            {e.transactions.some((t) => t.status === 'failed') ? <Banner tone="danger" body="A payout failed. Check your payout account or contact support." /> : null}

            <View style={{ gap: space.sm }}>
              <Text variant="heading" accessibilityRole="header">
                Your deals
              </Text>
              {txs.length ? (
                <Card padded={false} style={{ overflow: 'hidden' }}>
                  {txs.map((t, i) => (
                    <TxRow key={t.dealId} t={t} first={i === 0} onOpen={() => router.push(`/deal/${t.dealId}`)} />
                  ))}
                </Card>
              ) : (
                <EmptyState icon={Wallet} title="No earnings yet" body="Deals appear here once both sides agree on terms." />
              )}
            </View>

            <Card padded={false}>
              <ListRow
                icon={Wallet}
                label="Bank account for payouts"
                detail={e.payoutAccountStatus === 'not_available' ? 'Payout setup is not available yet' : accountOk ? undefined : 'Set this up to receive your money'}
                onPress={!accountOk && e.payoutAccountStatus !== 'not_available' ? () => router.push('/onboarding/payout') : undefined}
                trailing={<StatusChip label={PAYOUT_ACCOUNT[e.payoutAccountStatus]} tone={accountOk ? 'success' : e.payoutAccountStatus === 'restricted' ? 'danger' : 'warning'} />}
              />
              <View style={{ height: 1, backgroundColor: colors.border }} />
              <ListRow icon={LineChart} label="My results" detail="Views and numbers from your posts" onPress={() => router.push('/my-stats')} />
            </Card>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { gap: space.xs, padding: space.xl, borderRadius: radius.lg, backgroundColor: colors.navy900 },
  tx: { padding: space.lg, gap: space.sm },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
