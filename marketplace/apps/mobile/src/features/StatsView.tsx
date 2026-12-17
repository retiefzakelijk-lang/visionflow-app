import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { LineChart } from 'lucide-react-native';
import { formatAED, type StatsPerformer } from '@cm/shared';
import { useStats } from '@/api/queries';
import { Avatar, Card, ChevronForward, EmptyState, ErrorState, ListRow, LoadingState, Row, SampleBadge, Section, Segmented, Text } from '@/components';
import { formatCompactNumber, formatPercentBps } from '@/lib/format';
import { colors, radius, space } from '@/theme';

const RANGES = { '7': '7 days', '30': '30 days', '90': '90 days' } as const;
type RangeKey = keyof typeof RANGES;

const isoDate = (d: Date) => d.toISOString().slice(0, 10);
export function statsRange(days: string) {
  const now = new Date();
  return { from: isoDate(new Date(now.getTime() - Number(days) * 86400_000)), to: isoDate(now) };
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summary} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text variant="heading" color={colors.textInverse} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text variant="caption" color="#C9D3DD" numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text variant="smallStrong">{value}</Text>
      <Text variant="caption" muted numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** One influencer (or business): name, views, a bar against the best performer, and four short numbers. */
function PerformerRow({ p, top, role, onPress }: { p: StatsPerformer; top: number; role: 'business' | 'creator'; onPress: () => void }) {
  const share = top > 0 ? Math.max(0.04, p.views / top) : 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${p.name}, ${formatCompactNumber(p.views)} views from ${p.posts} post${p.posts === 1 ? '' : 's'}`}
      accessibilityHint="Opens the full results"
      onPress={onPress}
      style={({ pressed }) => [styles.performer, pressed && { backgroundColor: colors.navy50 }]}
      testID="performer-row"
    >
      <Row gap={space.md}>
        <Avatar uri={p.avatarUrl} initials={p.initials} size={44} />
        <View style={{ flex: 1, gap: 2 }}>
          <Row gap={space.xs}>
            <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
              {p.name}
            </Text>
            {p.isDemo ? <SampleBadge /> : null}
          </Row>
          <Text variant="caption" muted numberOfLines={1}>
            {p.posts} post{p.posts === 1 ? '' : 's'}
            {role === 'business' ? (p.costPerThousandViews != null ? ` · ${formatAED(p.costPerThousandViews)} per 1,000 views` : '') : ` · ${formatAED(p.amount, { compact: true })} earned`}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text variant="heading">{formatCompactNumber(p.views)}</Text>
          <Text variant="caption" muted>
            views
          </Text>
        </View>
        <ChevronForward />
      </Row>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.round(share * 100)}%` }]} />
      </View>
      <Row gap={space.sm}>
        <MiniStat label="Likes" value={formatCompactNumber(p.likes)} />
        <MiniStat label="Comments" value={formatCompactNumber(p.comments)} />
        <MiniStat label="Saves" value={formatCompactNumber(p.saves)} />
        <MiniStat label="Engaged" value={formatPercentBps(p.engagementBps)} />
      </Row>
    </Pressable>
  );
}

/** Results dashboard: three headline numbers, then one row per influencer. Tap a row for the full detail. */
export function StatsView({ role }: { role: 'business' | 'creator' }) {
  const router = useRouter();
  const [range, setRange] = useState<RangeKey>('30');
  const { from, to } = useMemo(() => statsRange(range), [range]);
  const q = useStats(from, to);
  const s = q.data;
  const top = s?.performers[0]?.views ?? 0;
  const interactions = s ? s.totals.likes + s.totals.comments + s.totals.saves : 0;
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
          <View style={styles.summaryCard}>
            <Summary label="Total views" value={formatCompactNumber(s.totals.views)} />
            <View style={styles.rule} />
            <Summary label="Interactions" value={formatCompactNumber(interactions)} />
            <View style={styles.rule} />
            <Summary label={role === 'business' ? 'Spent' : 'Earned'} value={formatAED(s.totals.spendOrEarnings, { compact: true })} />
          </View>

          <Section
            title={role === 'business' ? 'Influencers who posted' : 'Businesses you posted for'}
            subtitle={s.performers.length ? 'Best results first. Tap one for every post and number.' : undefined}
          >
            {s.performers.length ? (
              <Card padded={false} style={{ overflow: 'hidden' }}>
                {s.performers.map((p, i) => (
                  <View key={p.id} style={i ? { borderTopWidth: 1, borderTopColor: colors.border } : undefined}>
                    <PerformerRow p={p} top={top} role={role} onPress={() => router.push({ pathname: '/results/[id]', params: { id: p.id, days: range, role } })} />
                  </View>
                ))}
              </Card>
            ) : (
              <EmptyState
                icon={LineChart}
                title="No results in this period"
                body={role === 'business' ? 'Results appear here once a creator posts and adds the numbers.' : 'Add the numbers to your live posts from each deal.'}
              />
            )}
          </Section>

          {s.viewsByDay.length > 1 ? (
            <Card>
              <Text variant="smallStrong" style={{ marginBottom: space.sm }}>
                New views by day
              </Text>
              <View style={styles.bars} accessible accessibilityLabel={`Views by day, ${s.viewsByDay.length} days with data`}>
                {s.viewsByDay.slice(-14).map((d) => (
                  <View key={d.date} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                    <View style={[styles.bar, { height: Math.max(4, Math.round((d.views / maxViews) * 72)) }]} />
                    <Text variant="caption" muted style={{ fontSize: 9 }}>
                      {d.date.slice(8)}
                    </Text>
                  </View>
                ))}
              </View>
            </Card>
          ) : null}

          <Card>
            <Row gap={space.sm}>
              <MiniStat label="Active deals" value={String(s.totals.activeDeals)} />
              <MiniStat label="Completed" value={String(s.totals.completedDeals)} />
              <MiniStat label="Waiting for review" value={String(s.totals.waitingForReview)} />
            </Row>
          </Card>

          {s.needsAttention.length ? (
            <Section title="Needs your attention">
              <Card padded={false}>
                {s.needsAttention.map((n) => (
                  <ListRow key={n.dealId} label={n.label} detail={n.reference} onPress={() => router.push(`/deal/${n.dealId}`)} />
                ))}
              </Card>
            </Section>
          ) : null}
          <Text variant="caption" muted>
            Interactions are likes, comments and saves. Numbers are submitted by the creator with a screenshot unless marked as verified. Each post counts once, using its latest numbers.
          </Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  summaryCard: { flexDirection: 'row', backgroundColor: colors.navy900, borderRadius: radius.lg, paddingVertical: space.lg, paddingHorizontal: space.sm },
  summary: { flex: 1, alignItems: 'center', gap: 2, paddingHorizontal: space.xs },
  rule: { width: 1, backgroundColor: colors.navy800 },
  performer: { padding: space.lg, gap: space.md },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.navy100, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: colors.coral500 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 96 },
  bar: { width: '70%', maxWidth: 28, backgroundColor: colors.navy800, borderRadius: 3 },
});
