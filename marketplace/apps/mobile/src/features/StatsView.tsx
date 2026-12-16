import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { LineChart } from 'lucide-react-native';
import { METRIC_SOURCE_LABELS, formatAED, type MetricSource } from '@cm/shared';
import { useStats } from '@/api/queries';
import { Card, ChevronForward, EmptyState, ErrorState, ListRow, LoadingState, Row, Section, Segmented, Text } from '@/components';
import { formatCompactNumber, formatDateTime } from '@/lib/format';
import { colors, radius, space } from '@/theme';

const RANGES = { '7': 'Last 7 days', '30': 'Last 30 days', '90': 'Last 90 days' } as const;
type RangeKey = keyof typeof RANGES;

function isoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

function Tile({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <View style={[styles.tile, accent && { backgroundColor: colors.navy900, borderColor: colors.navy900 }]} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text variant="title" color={accent ? colors.textInverse : colors.textPrimary}>
        {value}
      </Text>
      <Text variant="caption" color={accent ? '#C9D3DD' : colors.textSecondary}>
        {label}
      </Text>
    </View>
  );
}

/** Stats dashboard (spec §8.8, §13). Every metric total states its provenance. */
export function StatsView({ role }: { role: 'business' | 'creator' }) {
  const router = useRouter();
  const [range, setRange] = useState<RangeKey>('30');
  const { from, to } = useMemo(() => {
    const now = new Date();
    return { from: isoDate(new Date(now.getTime() - Number(range) * 86400_000)), to: isoDate(now) };
  }, [range]);
  const q = useStats(from, to);
  const s = q.data;
  const provenance = s ? (Object.entries(s.provenance) as [MetricSource, number][]).filter(([, n]) => n > 0) : [];
  const maxViews = s ? Math.max(1, ...s.viewsByDay.map((d) => d.views)) : 1;

  return (
    <View style={{ gap: space.lg }}>
      <Segmented options={(Object.keys(RANGES) as RangeKey[]).map((k) => ({ value: k, label: RANGES[k] }))} value={range} onChange={setRange} />
      {q.isLoading ? (
        <LoadingState rows={2} />
      ) : q.isError || !s ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <>
          <View style={styles.grid}>
            <Tile accent label={role === 'business' ? 'Spend on deals' : 'Earnings'} value={formatAED(s.totals.spendOrEarnings, { compact: true })} />
            <Tile label="Active deals" value={String(s.totals.activeDeals)} />
            <Tile label="Completed deals" value={String(s.totals.completedDeals)} />
            <Tile label="Waiting for review" value={String(s.totals.waitingForReview)} />
          </View>
          <Section title="Post performance" subtitle={provenance.length ? `Source: ${provenance.map(([k, n]) => `${n} ${METRIC_SOURCE_LABELS[k].toLowerCase()}`).join(', ')}` : undefined}>
            {provenance.length ? (
              <>
                <View style={styles.grid}>
                  <Tile label="Views" value={formatCompactNumber(s.totals.views)} />
                  <Tile label="Likes" value={formatCompactNumber(s.totals.likes)} />
                  <Tile label="Comments" value={formatCompactNumber(s.totals.comments)} />
                  <Tile label="Saves" value={formatCompactNumber(s.totals.saves)} />
                  <Tile label="Code uses" value={formatCompactNumber(s.totals.promoCodeUses)} />
                  <Tile label="Link clicks" value={formatCompactNumber(s.totals.linkClicks)} />
                </View>
                {s.viewsByDay.length ? (
                  <Card>
                    <Text variant="smallStrong" style={{ marginBottom: space.sm }}>
                      New views by day
                    </Text>
                    <View style={styles.bars} accessible accessibilityLabel={`Views by day, ${s.viewsByDay.length} days with data`}>
                      {s.viewsByDay.slice(-14).map((d) => (
                        <View key={d.date} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                          <View style={[styles.bar, { height: Math.max(4, Math.round((d.views / maxViews) * 96)) }]} />
                          <Text variant="caption" muted style={{ fontSize: 9 }}>
                            {d.date.slice(8)}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </Card>
                ) : null}
              </>
            ) : (
              <EmptyState icon={LineChart} title="No post stats yet" body={role === 'business' ? 'Stats will appear after your creator submits a live post.' : 'Add stats to your live posts from each deal.'} />
            )}
          </Section>
          {s.needsAttention.length ? (
            <Section title="Needs your attention">
              <Card padded={false}>
                {s.needsAttention.map((n) => (
                  <ListRow key={n.dealId} label={n.label} detail={n.reference} onPress={() => router.push(`/deal/${n.dealId}`)} />
                ))}
              </Card>
            </Section>
          ) : null}
          {s.byCounterpart.length ? (
            <Section title={role === 'business' ? 'Views by creator' : 'Views by business'}>
              <Card padded={false}>
                {s.byCounterpart.map((c) => (
                  <ListRow key={c.id} label={c.name} detail={`${c.deals} deal${c.deals === 1 ? '' : 's'}`} trailing={<Text variant="bodyStrong">{formatCompactNumber(c.views)}</Text>} />
                ))}
              </Card>
            </Section>
          ) : null}
          {s.recentActivity.length ? (
            <Section title="Recent activity">
              <Card padded={false}>
                {s.recentActivity.slice(0, 8).map((a, i) => (
                  <ListRow key={`${a.dealId}-${i}`} label={a.description} detail={`${a.reference} · ${formatDateTime(a.createdAt)}`} onPress={() => router.push(`/deal/${a.dealId}`)} trailing={<ChevronForward />} />
                ))}
              </Card>
            </Section>
          ) : null}
          <Row>
            <Text variant="caption" muted>
              Figures are creator-submitted unless marked as verified. Totals use the latest snapshot per deal.
            </Text>
          </Row>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: {
    flexGrow: 1,
    flexBasis: '45%',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: space.lg,
    gap: 2,
  },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 120 },
  bar: { width: '70%', maxWidth: 28, backgroundColor: colors.navy800, borderRadius: 3 },
});
