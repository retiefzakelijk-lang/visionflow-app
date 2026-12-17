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

type Tx = EarningsDTO['transactions'][number];

/** Transactions are grouped by what the creator can do about them, most actionable first. */
const GROUPS: { title: string; hint: string; match: (t: Tx) => boolean }[] = [
  { title: 'Ready to cash out', hint: 'Send these to your bank account now.', match: (t) => t.canCashOut },
  { title: 'Needs attention', hint: 'A payout failed or the deal is on hold.', match: (t) => t.status === 'failed' || t.status === 'on_hold' },
  { title: 'Approved, on hold', hint: 'Cash out opens on the date shown.', match: (t) => t.status === 'payout_pending' && !t.canCashOut },
  { title: 'On the way to your bank', hint: 'Our payment partner is sending these.', match: (t) => t.status === 'payout_processing' },
  { title: 'Work in progress', hint: 'You receive these once the work is approved.', match: (t) => t.status === 'in_progress' || t.status === 'awaiting_payment' },
  { title: 'Paid', hint: 'Confirmed by our payment partner.', match: (t) => t.status === 'paid' },
];

function TransactionCard({ t, onOpen }: { t: Tx; onOpen: () => void }) {
  const [label, tone]: [string, Tone] = t.canCashOut
    ? ['Cash out available', 'success']
    : t.status === 'payout_pending' && t.availableAt
      ? [`Available ${formatDate(t.availableAt)}`, 'warning']
      : TX_LABEL[t.status];
  const feeLine = t.platformFee
    ? `${formatAED(t.grossAmount)} price, ${formatAED(t.platformFee)} platform fee included`
    : `${formatAED(t.grossAmount)} price, no platform fee`;
  return (
    <Card onPress={onOpen} accessibilityLabel={`${t.businessName}, ${label}, you receive ${formatAED(t.netPayout)}`}>
      <View style={{ gap: space.sm }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }} gap={space.md}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="bodyStrong">{t.businessName}</Text>
            <Text variant="caption" muted>
              {t.dealReference} · {formatDate(t.date)}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 2 }}>
            <Text variant="heading">{formatAED(t.netPayout)}</Text>
            <Text variant="caption" muted>
              You receive
            </Text>
          </View>
        </Row>
        <Row style={{ justifyContent: 'space-between' }} gap={space.sm}>
          <Text variant="small" muted style={{ flex: 1 }}>
            {feeLine}
          </Text>
          <StatusChip label={label} tone={tone} />
        </Row>
        {t.status === 'payout_pending' && t.availableAt && !t.canCashOut ? (
          <Text variant="small" muted>
            Not ready for cash out yet · available from {formatDateTime(t.availableAt)}
          </Text>
        ) : null}
        {t.providerReferenceMasked ? (
          <Text variant="caption" muted>
            Reference {t.providerReferenceMasked}
          </Text>
        ) : null}
        {t.canCashOut ? <Button label="Cash out" size="sm" onPress={onOpen} testID={`cash-out-${t.dealReference}`} /> : null}
      </View>
    </Card>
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
            <View style={{ gap: space.xs, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.navy900 }}>
              <Text variant="caption" color="#C9D3DD" style={{ textTransform: 'uppercase', letterSpacing: 0.6 }}>
                {e.creatorCashOutEnabled ? 'Available to cash out' : 'Paid to you so far'}
              </Text>
              <Text variant="title" color={colors.textInverse} testID="earnings-available">
                {formatAED(e.creatorCashOutEnabled ? e.availableAmount : e.paidAmount)}
              </Text>
              <Text variant="small" color="#C9D3DD">
                {e.creatorCashOutEnabled
                  ? 'After the platform fee. Earnings become available the day after the business approves your work.'
                  : 'After the platform fee. Payouts are sent per deal by our payment partner after release checks.'}
              </Text>
            </View>
            <Card>
              <Text variant="bodyStrong" style={{ marginBottom: space.xs }}>
                Still to come
              </Text>
              <KeyValue label="Approved, on hold" value={formatAED(e.onHoldAmount)} />
              <KeyValue label="Work in progress" value={formatAED(e.pendingAmount)} />
              <KeyValue label="On the way to your bank" value={formatAED(e.processingAmount)} last={!e.creatorCashOutEnabled} />
              {e.creatorCashOutEnabled ? <KeyValue label="Paid so far" value={formatAED(e.paidAmount)} last /> : null}
              {!e.walletSupported ? (
                <Text variant="small" muted style={{ marginTop: space.sm }}>
                  Our payment partner holds each payment until it is paid to your bank account. These amounts follow your deals.
                </Text>
              ) : null}
            </Card>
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
            {e.transactions.some((t) => t.status === 'failed') ? <Banner tone="danger" body="A payout failed. Check your payout account or contact support." /> : null}
            {e.transactions.length ? (
              GROUPS.map((g) => {
                const items = e.transactions.filter(g.match);
                if (!items.length) return null;
                return (
                  <View key={g.title} style={{ gap: space.sm }}>
                    <View style={{ gap: 2 }}>
                      <Text variant="heading" accessibilityRole="header">
                        {g.title}
                      </Text>
                      <Text variant="small" muted>
                        {g.hint}
                      </Text>
                    </View>
                    {items.map((t) => (
                      <TransactionCard key={t.dealId} t={t} onOpen={() => router.push(`/deal/${t.dealId}`)} />
                    ))}
                  </View>
                );
              })
            ) : (
              <EmptyState icon={Wallet} title="No earnings yet" body="Deals appear here once both sides agree on terms." />
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}
