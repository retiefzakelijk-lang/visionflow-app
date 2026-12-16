import { initialsOf } from '@/features/TabHeader';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Inbox, Megaphone } from 'lucide-react-native';
import { DELIVERABLE_LABELS, formatAED, type CampaignDTO, type DealSummaryDTO } from '@cm/shared';
import { useCampaigns, useDeal, useDeals } from '@/api/queries';
import { Avatar, Card, EmptyState, ErrorState, LoadingState, Row, SampleBadge, Segmented, StatusChip, Text } from '@/components';
import { CreatorStatusBanners } from '@/features/creatorStatus';
import { TabHeader } from '@/features/TabHeader';
import { formatDate, formatDateTime, humanize } from '@/lib/format';
import { colors, screenPadding, space } from '@/theme';

function OfferInboxCard({ deal, onPress }: { deal: DealSummaryDTO; onPress: () => void }) {
  const detail = useDeal(deal.id);
  const offer = detail.data?.activeOffer;
  return (
    <Card onPress={onPress} accessibilityLabel={`Offer from ${deal.counterpart.name}, ${deal.deliverableSummary}`} testID="offer-card">
      <View style={{ gap: space.md }}>
        <Row gap={space.md}>
          <Avatar uri={deal.counterpart.avatarUrl} initials={initialsOf(deal.counterpart.name)} size={44} />
          <View style={{ flex: 1, gap: 2 }}>
            <Row gap={space.xs}>
              <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
                {deal.counterpart.name}
              </Text>
              {deal.isDemo ? <SampleBadge /> : null}
            </Row>
            <Text variant="small" muted numberOfLines={1}>
              {deal.deliverableSummary}
            </Text>
          </View>
          <StatusChip label={deal.needsMyAction ? 'Your turn' : 'Waiting'} tone={deal.needsMyAction ? 'warning' : 'neutral'} />
        </Row>
        <View style={{ flexDirection: 'row', backgroundColor: colors.surfaceMuted, borderRadius: 12, padding: space.md, gap: space.md }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="caption" muted>
              Offer price
            </Text>
            <Text variant="bodyStrong">{formatAED(deal.price, { compact: true })}</Text>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="caption" muted>
              You receive
            </Text>
            <Text variant="bodyStrong" color={colors.success}>
              {offer ? formatAED(offer.quote.creatorPayout, { compact: true }) : '…'}
            </Text>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="caption" muted>
              Deadline
            </Text>
            <Text variant="bodyStrong">{offer ? `${offer.terms.deadlineDays} days` : '…'}</Text>
          </View>
        </View>
        {offer ? (
          <Text variant="caption" muted>
            {offer.terms.revisionsIncluded} revision{offer.terms.revisionsIncluded === 1 ? '' : 's'} · expires {formatDateTime(offer.expiresAt)}
          </Text>
        ) : null}
      </View>
    </Card>
  );
}

function CampaignCard({ c, onPress }: { c: CampaignDTO; onPress: () => void }) {
  const budget =
    c.budgetMin != null || c.budgetMax != null
      ? [c.budgetMin, c.budgetMax].filter((x): x is number => x != null).map((x) => formatAED(x, { compact: true })).join(' – ')
      : null;
  return (
    <Card onPress={onPress} accessibilityLabel={`${c.title} by ${c.business.name}`}>
      <View style={{ gap: space.sm }}>
        <Row gap={space.sm}>
          <Avatar uri={c.business.avatarUrl} initials={c.business.initials} size={36} />
          <Text variant="small" muted style={{ flex: 1 }} numberOfLines={1}>
            {c.business.name}
          </Text>
          {c.isDemo ? <SampleBadge /> : null}
        </Row>
        <Text variant="heading">{c.title}</Text>
        <Text variant="small" muted numberOfLines={2}>
          {c.description}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
          <StatusChip label={humanize(c.compensationType)} tone={c.compensationType === 'paid' ? 'success' : 'info'} />
          <StatusChip label={`${c.quantity} × ${DELIVERABLE_LABELS[c.deliverableType]}`} />
          {c.emirate ? <StatusChip label={c.emirate} /> : null}
        </View>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text variant="bodyStrong">{budget ?? 'Budget on request'}</Text>
          <Text variant="caption" muted>
            Apply by {formatDate(c.applicationDeadline)}
          </Text>
        </Row>
        {c.myApplication ? <StatusChip label={`Applied · ${humanize(c.myApplication.status)}`} tone="info" /> : null}
      </View>
    </Card>
  );
}

export default function Opportunities() {
  const router = useRouter();
  const [tab, setTab] = useState<'offers' | 'briefs'>('offers');
  const offers = useDeals('negotiating');
  const campaigns = useCampaigns({});
  const q = tab === 'offers' ? offers : campaigns;
  const pending = (offers.data?.items ?? []).slice().sort((a, b) => Number(b.needsMyAction) - Number(a.needsMyAction));

  return (
    <View style={{ flex: 1, backgroundColor: colors.cream50 }}>
      <TabHeader title="Opportunities" subtitle="Offers and campaign briefs for you">
        <Segmented
          options={[
            { value: 'offers', label: `Offers${pending.length ? ` (${pending.length})` : ''}` },
            { value: 'briefs', label: 'Campaign briefs' },
          ]}
          value={tab}
          onChange={setTab}
        />
      </TabHeader>
      <ScrollView contentContainerStyle={{ paddingHorizontal: screenPadding, paddingBottom: space.xxxl, gap: space.md }}>
        <CreatorStatusBanners />
        {q.isLoading ? (
          <LoadingState rows={3} />
        ) : q.isError ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        ) : tab === 'offers' ? (
          pending.length ? (
            pending.map((d) => <OfferInboxCard key={d.id} deal={d} onPress={() => router.push(`/deal/${d.id}`)} />)
          ) : (
            <EmptyState icon={Inbox} title="No offers right now" body="When a business sends you an offer, it appears here with your payout before you accept." />
          )
        ) : campaigns.data?.items.length ? (
          campaigns.data.items.map((c) => <CampaignCard key={c.id} c={c} onPress={() => router.push(`/campaign/${c.id}`)} />)
        ) : (
          <EmptyState icon={Megaphone} title="No open briefs" body="Businesses post campaign briefs here. Check back soon." />
        )}
      </ScrollView>
    </View>
  );
}
