import { useMemo } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { ExternalLink, LineChart } from 'lucide-react-native';
import { formatAED, type StatsPost } from '@cm/shared';
import { useStats } from '@/api/queries';
import { Avatar, Button, Card, EmptyState, ErrorState, LoadingState, Row, SampleBadge, Screen, Section, SourceBadge, Text } from '@/components';
import { MiniStat, statsRange } from '@/features/StatsView';
import { formatCompactNumber, formatDate, formatPercentBps } from '@/lib/format';
import { colors, radius, space } from '@/theme';

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.tile} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text variant="heading">{value}</Text>
      <Text variant="caption" muted>
        {label}
      </Text>
    </View>
  );
}

function PostCard({ post, role, onDeal }: { post: StatsPost; role: 'business' | 'creator'; onDeal: () => void }) {
  return (
    <Card testID="result-post">
      <View style={{ gap: space.md }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }} gap={space.md}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="bodyStrong">{post.title}</Text>
            <Text variant="caption" muted>
              {post.reference} · numbers from {formatDate(post.capturedAt)}
            </Text>
          </View>
          <SourceBadge source={post.source} />
        </Row>
        <Row gap={space.sm}>
          <MiniStat label="Views" value={formatCompactNumber(post.views)} />
          <MiniStat label="Likes" value={formatCompactNumber(post.likes)} />
          <MiniStat label="Comments" value={formatCompactNumber(post.comments)} />
          <MiniStat label="Saves" value={formatCompactNumber(post.saves)} />
        </Row>
        <Row gap={space.sm}>
          <MiniStat label="Shares" value={formatCompactNumber(post.shares)} />
          <MiniStat label="Code uses" value={formatCompactNumber(post.promoCodeUses)} />
          <MiniStat label="Link clicks" value={formatCompactNumber(post.linkClicks)} />
          <MiniStat label={role === 'business' ? 'You paid' : 'You receive'} value={formatAED(post.amount, { compact: true })} />
        </Row>
        <Row gap={space.sm}>
          {post.postUrl ? <Button label="Open post" icon={ExternalLink} variant="secondary" size="sm" style={{ flex: 1 }} onPress={() => void Linking.openURL(post.postUrl!)} /> : null}
          <Button label="Open deal" variant="secondary" size="sm" style={{ flex: 1 }} onPress={onDeal} />
        </Row>
      </View>
    </Card>
  );
}

/** Full results for one influencer (business view) or one business (creator view). */
export default function ResultsDetail() {
  const { id, days = '30', role = 'business' } = useLocalSearchParams<{ id: string; days?: string; role?: 'business' | 'creator' }>();
  const router = useRouter();
  const { from, to } = useMemo(() => statsRange(days), [days]);
  const q = useStats(from, to);
  const p = q.data?.performers.find((x) => x.id === id);

  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => q.refetch()} testID="results-detail">
      <Stack.Screen options={{ title: p?.name ?? 'Results' }} />
      {q.isLoading ? (
        <LoadingState variant="detail" />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : !p ? (
        <EmptyState icon={LineChart} title="No results in this period" body="Go back and choose a longer period." actionLabel="Back" onAction={() => router.back()} />
      ) : (
        <View style={{ gap: space.lg }}>
          <Row gap={space.md}>
            <Avatar uri={p.avatarUrl} initials={p.initials} size={56} />
            <View style={{ flex: 1, gap: 2 }}>
              <Row gap={space.xs}>
                <Text variant="title" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {p.name}
                </Text>
                {p.isDemo ? <SampleBadge /> : null}
              </Row>
              <Text variant="small" muted>
                {p.posts} post{p.posts === 1 ? '' : 's'} in the last {days} days
              </Text>
            </View>
          </Row>
          <View style={styles.grid}>
            <Tile label="Views" value={formatCompactNumber(p.views)} />
            <Tile label="Engagement" value={formatPercentBps(p.engagementBps)} />
            <Tile label="Likes" value={formatCompactNumber(p.likes)} />
            <Tile label="Comments" value={formatCompactNumber(p.comments)} />
            <Tile label="Saves" value={formatCompactNumber(p.saves)} />
            <Tile label={role === 'business' ? 'You paid' : 'You earned'} value={formatAED(p.amount, { compact: true })} />
          </View>
          {role === 'business' && p.costPerThousandViews != null ? (
            <Card tone="muted">
              <Text variant="bodyStrong">{formatAED(p.costPerThousandViews)} per 1,000 views</Text>
              <Text variant="small" muted>
                What you paid divided by the views so far. Lower is better value.
              </Text>
            </Card>
          ) : null}
          <Section title="Posts">
            <View style={{ gap: space.md }}>
              {p.items.map((post) => (
                <PostCard key={post.dealId} post={post} role={role} onDeal={() => router.push(`/deal/${post.dealId}`)} />
              ))}
            </View>
          </Section>
          {role === 'business' ? <Button label="View profile" variant="secondary" onPress={() => router.push(`/creator/${p.id}`)} /> : null}
          <Text variant="caption" muted>
            Engagement is likes, comments and saves divided by views. Numbers are submitted by the creator with a screenshot unless marked as verified.
          </Text>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { flexGrow: 1, flexBasis: '45%', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: space.md, gap: 2 },
});
