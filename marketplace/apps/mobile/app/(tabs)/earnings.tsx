import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { LineChart, Wallet } from 'lucide-react-native';
import { formatAED, type EarningsDTO } from '@cm/shared';
import { useEarnings } from '@/api/queries';
import { Banner, Button, Card, EmptyState, ErrorState, KeyValue, ListRow, LoadingState, Row, StatusChip, Text } from '@/components';
import { TabHeader } from '@/features/TabHeader';
import { formatDate, formatDateTime } from '@/lib/format';
import { colors, radius, screenPadding, space, type Tone } from '@/theme';

const TX_LABEL: Record<EarningsDTO['transactions'][number]['status'], [string, Tone]> = {
  awaiting_payment: ['Awaiting payment', 'neutral'],
  in_progress: ['In progress', 'info'],
  payout_pending: ['Payout pending', 'warning'],
  payout_processing: ['Payout processing', 'warning'],
  paid: ['Paid', 'success'],
  failed: ['Payout failed', 'danger'],
  on_hold: ['On hold', 'danger'],
};

const PAYOUT_ACCOUNT: Record<EarningsDTO['payoutAccountStatus'], string> = {
  not_started: 'Not set up',
  not_available: 'Not available yet',
  pending: 'Setup in progress',
  enabled: 'Ready for payouts',
  restricted: 'Restricted — action needed',
};

function Summary({ label, amount, note, strong }: { label: string; amount: number; note: string; strong?: boolean }) {
  return (
    <View style={{ flex: 1, gap: 2, padding: space.md, borderRadius: radius.md, backgroundColor: strong ? colors.navy900 : colors.surface, borderWidth: 1, borderColor: strong ? colors.navy900 : colors.border }}>
      <Text variant="caption" color={strong ? '#C9D3DD' : colors.textSecondary}>
        {label}
      </Text>
      <Text variant="bodyStrong" numberOfLines={1} adjustsFontSizeToFit color={strong ? colors.textInverse : colors.textPrimary}>
        {formatAED(amount, { compact: true })}
      </Text>
      <Text variant="caption" color={strong ? '#C9D3DD' : colors.textSecondary}>
        {note}
      </Text>
    </View>
  );
}

export default function Earnings() {
  const router = useRouter();
  const q = useEarnings();
  const e = q.data;
  return (
    <View style={{ flex: 1, backgroundColor: colors.cream50 }}>
      <TabHeader title="Earnings" subtitle="Payouts from your deals" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: screenPadding, paddingBottom: space.xxxl, gap: space.lg }}>
        {q.isLoading ? (
          <LoadingState rows={3} />
        ) : q.isError || !e ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        ) : (
          <>
            {e.creatorCashOutEnabled ? (
              <Card>
                <View style={{ gap: space.sm }}>
                  <Text variant="caption" muted style={{ textTransform: 'uppercase', letterSpacing: 0.6 }}>
                    Available to cash out
                  </Text>
                  <Text variant="title" testID="earnings-available">
                    {formatAED(e.availableAmount)}
                  </Text>
                  <Text variant="small" muted>
                    {e.onHoldAmount > 0
                      ? `${formatAED(e.onHoldAmount)} is not ready for cash out yet. Earnings become available the day after approval.`
                      : 'Earnings become available the day after the business approves your work.'}
                  </Text>
                </View>
              </Card>
            ) : null}
            <Row gap={space.sm} style={{ alignItems: 'stretch' }}>
              <Summary label="Pending" amount={e.pendingAmount} note={e.onHoldAmount ? 'Incl. on hold' : 'Not yet released'} />
              <Summary label="Processing" amount={e.processingAmount} note="With payment partner" />
              <Summary strong label="Paid" amount={e.paidAmount} note="Confirmed by partner" />
            </Row>
            {!e.walletSupported ? (
              <Text variant="small" muted>
                {e.creatorCashOutEnabled
                  ? 'These amounts track your deals. Our payment partner holds the payment; you cash out each deal to your bank account once it is available.'
                  : 'These amounts track your deals. They are not a balance you can withdraw; payouts are sent per deal by our payment partner after release checks.'}
              </Text>
            ) : null}
            <Card>
              <Row style={{ justifyContent: 'space-between' }}>
                <Row gap={space.sm}>
                  <Wallet size={18} color={colors.navy800} />
                  <Text variant="bodyStrong">Payout account</Text>
                </Row>
                <StatusChip label={PAYOUT_ACCOUNT[e.payoutAccountStatus]} tone={e.payoutAccountStatus === 'enabled' ? 'success' : e.payoutAccountStatus === 'restricted' ? 'danger' : 'warning'} />
              </Row>
              {e.payoutAccountStatus !== 'enabled' && e.payoutAccountStatus !== 'not_available' ? (
                <Button label="Set up payouts" variant="secondary" size="sm" style={{ marginTop: space.md }} onPress={() => router.push('/onboarding/payout')} />
              ) : null}
              {e.payoutAccountStatus === 'not_available' ? (
                <Text variant="small" muted style={{ marginTop: space.sm }}>
                  Payout setup is not available yet. Payouts can't be activated until setup is complete.
                </Text>
              ) : null}
            </Card>
            <Card padded={false}>
              <ListRow icon={LineChart} label="My stats" detail="Views and results from your posts" onPress={() => router.push('/my-stats')} />
            </Card>
            <Text variant="heading" accessibilityRole="header">
              Transactions
            </Text>
            {e.transactions.length ? (
              e.transactions.map((t) => {
                const [label, tone]: [string, Tone] = t.canCashOut
                  ? ['Cash out available', 'success']
                  : t.status === 'payout_pending' && t.availableAt
                    ? [`Available ${formatDate(t.availableAt)}`, 'warning']
                    : TX_LABEL[t.status];
                return (
                  <Card key={t.dealId} onPress={() => router.push(`/deal/${t.dealId}`)} accessibilityLabel={`${t.businessName}, ${label}, net ${formatAED(t.netPayout)}`}>
                    <View style={{ gap: space.sm }}>
                      <Row style={{ justifyContent: 'space-between' }}>
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text variant="bodyStrong">{t.businessName}</Text>
                          <Text variant="caption" muted>
                            {t.dealReference} · {formatDate(t.date)}
                          </Text>
                        </View>
                        <StatusChip label={label} tone={tone} />
                      </Row>
                      <View>
                        <KeyValue label="Deal value" value={formatAED(t.grossAmount)} />
                        <KeyValue label="Platform fee" value={t.platformFee ? `− ${formatAED(t.platformFee)}` : formatAED(0)} />
                        {t.otherDeductions ? <KeyValue label="Other deductions" value={`− ${formatAED(t.otherDeductions)}`} /> : null}
                        <KeyValue label="Net payout" value={formatAED(t.netPayout)} last={!t.providerReferenceMasked} />
                        {t.providerReferenceMasked ? <KeyValue label="Reference" value={t.providerReferenceMasked} last /> : null}
                      </View>
                      {t.status === 'payout_pending' && t.availableAt && !t.canCashOut ? (
                        <Text variant="small" muted>
                          Not ready for cash out yet · available from {formatDateTime(t.availableAt)}
                        </Text>
                      ) : null}
                      {t.canCashOut ? (
                        <Button label="Cash out" size="sm" onPress={() => router.push(`/deal/${t.dealId}`)} testID={`cash-out-${t.dealReference}`} />
                      ) : null}
                    </View>
                  </Card>
                );
              })
            ) : (
              <EmptyState icon={Wallet} title="No earnings yet" body="Deals appear here once both sides agree on terms." />
            )}
            {e.transactions.some((t) => t.status === 'failed') ? <Banner tone="danger" body="A payout failed. Check your payout account or contact support." /> : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}
