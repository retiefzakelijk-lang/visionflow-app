import { StyleSheet, View } from 'react-native';
import { PLATFORM_LABELS, type SocialAccountDTO } from '@cm/shared';
import { Card, Row, SourceBadge, Text } from '@/components';
import { openLink } from '@/features/LegalLinks';
import { formatCompactNumber, formatDate, formatPercentBps } from '@/lib/format';
import { colors, radius, space } from '@/theme';
import { Metric } from './CreatorCard';

export function SocialAccountCard({ account }: { account: SocialAccountDTO }) {
  return (
    <Card>
      <View style={{ gap: space.md }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ gap: 2, flex: 1 }}>
            <Text variant="bodyStrong">{PLATFORM_LABELS[account.platform]}</Text>
            <Text variant="small" color={colors.navy800} accessibilityRole="link" onPress={() => openLink(account.profileUrl)}>
              @{account.handle}
            </Text>
          </View>
          <SourceBadge source={account.source} />
        </Row>
        <View style={styles.metrics}>
          <Metric label="Followers" value={formatCompactNumber(account.followers)} />
          <Metric label="Avg views" value={formatCompactNumber(account.avgViews)} />
          <Metric label="Engagement" value={formatPercentBps(account.engagementBps)} />
          <Metric label="UAE share" value={formatPercentBps(account.uaeAudienceBps)} />
        </View>
        <Text variant="caption" muted>
          Last updated {formatDate(account.updatedAt)}
          {account.source === 'creator_submitted' ? ' · Values entered by the creator and not independently verified' : ''}
          {account.hasEvidence ? ' · Screenshot evidence on file' : ''}
        </Text>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  metrics: { flexDirection: 'row', backgroundColor: colors.surfaceMuted, borderRadius: radius.md, paddingVertical: space.sm + 2 },
});
