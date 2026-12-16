import { StyleSheet, View } from 'react-native';
import { formatAED, METRIC_SOURCE_LABELS, PLATFORM_LABELS, type CreatorCard as CreatorCardDTO } from '@cm/shared';
import { Avatar, Card, ChevronForward, Row, SampleBadge, Text, VerifiedBadge } from '@/components';
import { formatCompactNumber, formatPercentBps } from '@/lib/format';
import { colors, radius, space } from '@/theme';

export function placeLabel(city: string, emirate: string): string {
  return city && city !== emirate ? `${city}, ${emirate}` : emirate || city;
}

export function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metric} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text variant="bodyStrong">{value}</Text>
      <Text variant="caption" muted numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function CreatorCardView({ creator, onPress }: { creator: CreatorCardDTO; onPress: () => void }) {
  const niche = creator.primaryCategory?.name ?? creator.categories[0]?.name ?? 'Creator';
  return (
    <Card onPress={onPress} accessibilityLabel={`${creator.displayName}, ${niche}, ${creator.city}`} accessibilityHint="Opens the creator profile" testID="creator-card">
      <View style={{ gap: space.md }}>
        <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
          <Avatar uri={creator.avatarUrl} initials={creator.initials} size={56} />
          <View style={{ flex: 1, gap: 4 }}>
            <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
              <Text variant="heading" numberOfLines={1} style={{ flexShrink: 1 }}>
                {creator.displayName}
              </Text>
              {creator.profileVerified ? <VerifiedBadge /> : null}
              {creator.isDemo ? <SampleBadge /> : null}
            </Row>
            <Text variant="small" muted numberOfLines={1}>
              {niche} · {placeLabel(creator.city, creator.emirate)}
            </Text>
            <Text variant="caption" color={colors.navy800} numberOfLines={1}>
              {creator.platforms.map((p) => PLATFORM_LABELS[p]).join(' · ') || 'No platforms yet'}
            </Text>
          </View>
        </Row>
        <View style={styles.metrics}>
          <Metric label="Followers" value={formatCompactNumber(creator.followers)} />
          <Metric label="Avg views" value={formatCompactNumber(creator.avgViews)} />
          <Metric label="Engagement" value={formatPercentBps(creator.engagementBps)} />
          {creator.uaeAudienceBps != null ? <Metric label="UAE share" value={formatPercentBps(creator.uaeAudienceBps)} /> : null}
        </View>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ gap: 2 }}>
            <Text variant="caption" muted>
              {creator.metricsSource ? `Metrics: ${METRIC_SOURCE_LABELS[creator.metricsSource]}` : 'No metrics submitted'}
            </Text>
            <Text variant="bodyStrong">{creator.startingPrice != null ? `From ${formatAED(creator.startingPrice, { compact: true })}` : 'No packages yet'}</Text>
          </View>
          <Row gap={space.xs}>
            <Text variant="smallStrong" color={colors.navy800}>
              View profile
            </Text>
            <ChevronForward color={colors.navy800} />
          </Row>
        </Row>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  metrics: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    paddingVertical: space.sm + 2,
    paddingHorizontal: space.xs,
  },
  metric: { flex: 1, alignItems: 'center', gap: 2 },
});
