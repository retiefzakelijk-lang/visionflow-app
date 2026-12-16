import { View } from 'react-native';
import { DELIVERABLE_LABELS, PLATFORM_LABELS, formatAED, type PackageDTO } from '@cm/shared';
import { Button, Card, KeyValue, Row, StatusChip, Text } from '@/components';
import { formatDuration, formatUsageDays } from '@/lib/format';
import { space } from '@/theme';

export function PackageCard({ pkg, onRequest, actionLabel = 'Request this package', onEdit }: { pkg: PackageDTO; onRequest?: () => void; actionLabel?: string; onEdit?: () => void }) {
  return (
    <Card>
      <View style={{ gap: space.md }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text variant="heading">{pkg.title}</Text>
            <Text variant="small" muted>
              {pkg.quantity} × {DELIVERABLE_LABELS[pkg.deliverableType]} · {PLATFORM_LABELS[pkg.platform]}
            </Text>
          </View>
          <Text variant="heading">{formatAED(pkg.price, { compact: true })}</Text>
        </Row>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
          <StatusChip label={pkg.deliveryMode === 'posted' ? 'Posted on creator channel' : 'UGC only (not posted)'} tone="info" />
          <StatusChip label={`${pkg.revisionsIncluded} revision${pkg.revisionsIncluded === 1 ? '' : 's'}`} />
          <StatusChip label={`${pkg.deliveryDays} day delivery`} />
        </View>
        {pkg.description ? (
          <Text variant="small" muted>
            {pkg.description}
          </Text>
        ) : null}
        <View>
          {pkg.maxDurationSeconds ? <KeyValue label="Max length" value={formatDuration(pkg.maxDurationSeconds)} /> : null}
          <KeyValue label="Usage rights" value={pkg.usageRights} />
          <KeyValue label="Usage period" value={formatUsageDays(pkg.usageRightsDays)} last={!pkg.addons.length} />
          {pkg.addons.length ? (
            <KeyValue last label="Add-ons" value={pkg.addons.map((a) => `${a.title} (${formatAED(a.price, { compact: true })})`).join(', ')} />
          ) : null}
        </View>
        {onRequest ? <Button label={actionLabel} variant="secondary" onPress={onRequest} /> : null}
        {onEdit ? <Button label="Edit package" variant="secondary" size="sm" onPress={onEdit} /> : null}
      </View>
    </Card>
  );
}
