import { initialsOf } from '@/features/TabHeader';
import { StyleSheet, View } from 'react-native';
import { ArrowRight, Clock } from 'lucide-react-native';
import { formatAED, type DealSummaryDTO } from '@cm/shared';
import { Avatar, Card, Row, SampleBadge, StatusChip, Text } from '@/components';
import { dealTone } from '@/lib/deals';
import { formatDate, relativeTime } from '@/lib/format';
import { colors, radius, space } from '@/theme';

export function DealCard({ deal, onPress }: { deal: DealSummaryDTO; onPress: () => void }) {
  return (
    <Card
      onPress={onPress}
      testID="deal-card"
      accessibilityLabel={`${deal.counterpart.name}, ${deal.deliverableSummary}, ${deal.statusLabel}, ${formatAED(deal.price)}. Next: ${deal.nextStep}`}
    >
      <View style={{ gap: space.md }}>
        <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
          <Avatar uri={deal.counterpart.avatarUrl} initials={initialsOf(deal.counterpart.name)} size={44} />
          <View style={{ flex: 1, gap: 2 }}>
            <Row gap={space.xs} style={{ flexWrap: 'wrap' }}>
              <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
                {deal.counterpart.name}
              </Text>
              {deal.isDemo ? <SampleBadge /> : null}
            </Row>
            <Text variant="small" muted numberOfLines={1}>
              {deal.deliverableSummary}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            <Text variant="bodyStrong">{formatAED(deal.price, { compact: true })}</Text>
            <Text variant="caption" muted>
              {deal.reference}
            </Text>
          </View>
        </Row>
        <Row style={{ justifyContent: 'space-between' }}>
          <StatusChip label={deal.statusLabel} tone={dealTone(deal.status)} />
          <Row gap={4}>
            <Clock size={12} color={colors.textSecondary} />
            <Text variant="caption" muted>
              {deal.deadlineAt ? `Due ${formatDate(deal.deadlineAt)}` : `Updated ${relativeTime(deal.updatedAt)}`}
            </Text>
          </Row>
        </Row>
        <View style={[styles.next, deal.needsMyAction && styles.nextAction]}>
          {deal.needsMyAction ? <View style={styles.dot} /> : null}
          <Text variant="smallStrong" color={deal.needsMyAction ? colors.navy900 : colors.textSecondary} style={{ flex: 1 }}>
            {deal.needsMyAction ? deal.nextStep : `Next: ${deal.nextStep}`}
          </Text>
          {deal.needsMyAction ? <ArrowRight size={16} color={colors.navy900} /> : null}
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  next: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted,
  },
  nextAction: { backgroundColor: colors.coral100 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.coral500 },
});
