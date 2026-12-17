import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { Check, Circle, ExternalLink } from 'lucide-react-native';
import {
  DISPUTE_REASONS,
  METRIC_SOURCE_LABELS,
  PLATFORM_LABELS,
  formatAED,
  type ContentSubmissionDTO,
  type DealDetailDTO,
  type MetricsSnapshotDTO,
  type OfferVersionDTO,
  type PostLinkDTO,
} from '@cm/shared';
import { Card, KeyValue, Row, SourceBadge, StatusChip, Text } from '@/components';
import { AdvisoryNotes, CheckReport } from '@/features/content/CheckReport';
import { MediaViewer, Thumb } from '@/features/content/MediaView';
import { openLink } from '@/features/LegalLinks';
import { formatCompactNumber, formatDate, formatDateTime, humanize, relativeTime } from '@/lib/format';
import { PAYMENT_STATUS_LABELS, PAYOUT_STATUS_LABELS, releaseStates } from '@/lib/dealActions';
import { colors, screenPadding, space } from '@/theme';
import { QuoteBreakdown } from './QuoteBreakdown';
import { TermsSummary } from './TermsSummary';

export function OfferCard({ offer, viewer, counterpartName }: { offer: OfferVersionDTO; viewer: 'business' | 'creator'; counterpartName: string }) {
  const mine = offer.senderRole === viewer;
  const expired = new Date(offer.expiresAt).getTime() < Date.now();
  return (
    <Card>
      <View style={{ gap: space.md }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ gap: 2, flex: 1 }}>
            <Text variant="bodyStrong">
              {mine ? 'Your offer' : `Offer from ${counterpartName}`} · version {offer.version}
            </Text>
            <Text variant="caption" muted>
              Sent {relativeTime(offer.createdAt)} · {expired ? 'Expired' : `Expires ${formatDateTime(offer.expiresAt)}`}
            </Text>
          </View>
          <StatusChip label={humanize(offer.status)} tone={offer.status === 'active' ? 'warning' : offer.status === 'accepted' ? 'success' : 'neutral'} />
        </Row>
        {offer.message ? (
          <View style={{ backgroundColor: colors.surfaceMuted, borderRadius: 10, padding: space.md }}>
            <Text variant="small">“{offer.message}”</Text>
          </View>
        ) : null}
        <TermsSummary terms={offer.terms} showPrice={false} />
        <View style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.sm }}>
          <QuoteBreakdown quote={offer.quote} viewer={viewer} context="offer" />
        </View>
      </View>
    </Card>
  );
}

export function PaymentSection({ deal }: { deal: DealDetailDTO }) {
  const viewer = deal.viewerRole === 'creator' ? 'creator' : 'business';
  const states = releaseStates(deal);
  return (
    <Card>
      <View style={{ gap: space.md }}>
        {deal.quote ? <QuoteBreakdown quote={deal.quote} viewer={viewer} context={viewer === 'business' ? 'checkout' : 'offer'} /> : null}
        <View>
          <KeyValue label="Payment" value={deal.payment ? PAYMENT_STATUS_LABELS[deal.payment.status] : 'Not paid yet'} />
          {deal.payment ? <KeyValue label="Amount charged" value={formatAED(deal.payment.amount)} /> : null}
          {deal.payment && deal.payment.refundedAmount > 0 ? <KeyValue label="Refunded" value={formatAED(deal.payment.refundedAmount)} /> : null}
          <KeyValue
            label="Payout"
            value={deal.payout ? `${PAYOUT_STATUS_LABELS[deal.payout.status]}${deal.payout.providerReferenceMasked ? ` · ${deal.payout.providerReferenceMasked}` : ''}` : 'Not started'}
            last
          />
        </View>
        <View style={{ gap: space.xs }}>
          {states.map((s) => (
            <Row key={s.key} gap={space.sm}>
              {s.done ? <Check size={16} color={colors.success} strokeWidth={2.5} /> : <Circle size={14} color={colors.borderStrong} />}
              <Text variant="small" color={s.done ? colors.textPrimary : colors.textSecondary}>
                {s.label}
              </Text>
            </Row>
          ))}
        </View>
      </View>
    </Card>
  );
}

function submissionTone(s: ContentSubmissionDTO['status']) {
  return s === 'approved' ? 'success' : s === 'changes_requested' || s === 'platform_flagged' || s === 'auto_declined' ? 'danger' : s === 'superseded' ? 'neutral' : 'warning';
}

const SUBMISSION_LABELS: Partial<Record<ContentSubmissionDTO['status'], string>> = {
  auto_declined: 'Declined by checks',
  in_review: 'With the business',
};

export function SubmissionsSection({
  submissions,
  revisionsUsed,
  revisionsIncluded,
  viewer: viewerRole = 'business',
}: {
  submissions: ContentSubmissionDTO[];
  revisionsUsed: number;
  revisionsIncluded: number;
  viewer?: 'business' | 'creator' | 'admin';
}) {
  const [viewer, setViewer] = useState<{ uri: string | null; mimeType: string; caption?: string | null } | null>(null);
  const { width } = useWindowDimensions();
  const size = Math.floor((Math.min(width, 520) - screenPadding * 2 - space.lg * 2 - space.sm * 2) / 3);
  if (!submissions.length) return <Text muted>No content submitted yet.</Text>;
  return (
    <View style={{ gap: space.md }}>
      <Text variant="small" muted>
        Revisions used: {revisionsUsed} of {revisionsIncluded}
      </Text>
      {submissions.map((s) => (
        <Card key={s.id}>
          <View style={{ gap: space.md }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text variant="bodyStrong">Version {s.version}</Text>
              <StatusChip label={SUBMISSION_LABELS[s.status] ?? humanize(s.status)} tone={submissionTone(s.status)} />
            </Row>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {s.files.map((f) => (
                <Thumb
                  key={f.id}
                  uri={f.url}
                  isVideo={f.mimeType.startsWith('video/')}
                  size={size}
                  label={f.fileName}
                  onPress={() => setViewer({ uri: f.url, mimeType: f.mimeType, caption: s.caption })}
                />
              ))}
            </View>
            {s.caption ? <Text variant="small">{s.caption}</Text> : null}
            <Text variant="caption" muted>
              {PLATFORM_LABELS[s.platform]} · submitted {formatDateTime(s.createdAt)}
            </Text>
            {s.automatedCheck && (s === submissions[0] || s.status === 'auto_declined') && (s.status === 'auto_declined' || viewerRole !== 'creator') ? (
              <CheckReport report={s.automatedCheck} audience={viewerRole === 'creator' ? 'creator' : 'business'} compact />
            ) : null}
            {s === submissions[0] && viewerRole !== 'creator' ? <AdvisoryNotes advisory={s.aiAdvisory} /> : null}
            {s.reviews.map((r) => (
              <View key={r.id} style={{ backgroundColor: r.decision === 'approve' ? colors.successBg : colors.warningBg, borderRadius: 10, padding: space.md, gap: 4 }}>
                <Text variant="smallStrong">
                  {r.decision === 'approve' ? 'Approved' : 'Changes requested'} by {r.reviewerRole === 'admin' ? 'our team' : 'the business'}
                </Text>
                {r.failedItems.length ? <Text variant="small">Items to fix: {r.failedItems.map(humanize).join(', ')}</Text> : null}
                {r.comment ? <Text variant="small">{r.comment}</Text> : null}
                {r.timestampSeconds != null ? <Text variant="caption" muted>At {r.timestampSeconds}s in the video</Text> : null}
              </View>
            ))}
          </View>
        </Card>
      ))}
      <MediaViewer item={viewer} onClose={() => setViewer(null)} />
    </View>
  );
}

export function PostLinksSection({ links }: { links: PostLinkDTO[] }) {
  if (!links.length) return <Text muted>No live post submitted yet.</Text>;
  return (
    <View style={{ gap: space.md }}>
      {links.map((l) => (
        <Card key={l.id} onPress={() => openLink(l.url)} accessibilityLabel={`Open post on ${PLATFORM_LABELS[l.platform]}`}>
          <View style={{ gap: space.sm }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text variant="bodyStrong">{PLATFORM_LABELS[l.platform]} post</Text>
              <StatusChip label={humanize(l.status)} tone={l.status === 'confirmed' ? 'success' : l.status === 'flagged' ? 'danger' : 'warning'} />
            </Row>
            <Row gap={space.xs}>
              <ExternalLink size={14} color={colors.navy800} />
              <Text variant="small" color={colors.navy800} numberOfLines={1} style={{ flex: 1 }}>
                {l.url}
              </Text>
            </Row>
            <Text variant="caption" muted>
              {l.evidence.length} screenshot{l.evidence.length === 1 ? '' : 's'} · submitted {formatDateTime(l.createdAt)}
            </Text>
            {l.linkCheck ? (
              <Text variant="caption" muted>
                Link checked: a {PLATFORM_LABELS[l.platform]} post link.{' '}
                {l.linkCheck.verification === 'verified' ? 'Confirmed live through the platform.' : l.linkCheck.verificationDetail}
              </Text>
            ) : null}
            {l.comment ? <Text variant="small">Business note: {l.comment}</Text> : null}
          </View>
        </Card>
      ))}
    </View>
  );
}

export function MetricsSection({ metrics }: { metrics: MetricsSnapshotDTO[] }) {
  if (!metrics.length) return <Text muted>Stats will appear after the creator submits a live post.</Text>;
  return (
    <View style={{ gap: space.md }}>
      {metrics.map((m) => (
        <Card key={m.id}>
          <View style={{ gap: space.sm }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text variant="small" muted>
                Captured {formatDate(m.capturedAt)}
              </Text>
              <SourceBadge source={m.source} />
            </Row>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: space.sm }}>
              {(
                [
                  ['Views', m.views],
                  ['Likes', m.likes],
                  ['Comments', m.comments],
                  ['Saves', m.saves],
                  ['Shares', m.shares],
                  ['Code uses', m.promoCodeUses],
                  ['Link clicks', m.linkClicks],
                ] as const
              )
                .filter(([, v]) => v != null)
                .map(([k, v]) => (
                  <View key={k} style={{ width: '33%', gap: 2 }}>
                    <Text variant="bodyStrong">{formatCompactNumber(v)}</Text>
                    <Text variant="caption" muted>
                      {k}
                    </Text>
                  </View>
                ))}
            </View>
            <Text variant="caption" muted>
              Source: {METRIC_SOURCE_LABELS[m.source]}
              {m.hasEvidence ? ' · screenshot evidence on file' : ''}
            </Text>
          </View>
        </Card>
      ))}
    </View>
  );
}

export function DisputeCard({ dispute }: { dispute: NonNullable<DealDetailDTO['dispute']> }) {
  const reason = (DISPUTE_REASONS as readonly string[]).includes(dispute.reason) ? humanize(dispute.reason) : dispute.reason;
  return (
    <Card>
      <View style={{ gap: space.sm }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text variant="bodyStrong">Dispute · {reason}</Text>
          <StatusChip label={humanize(dispute.status)} tone={dispute.status === 'resolved' ? 'success' : 'danger'} />
        </Row>
        <Text variant="small">{dispute.description}</Text>
        <Text variant="caption" muted>
          Opened by the {dispute.openedByRole} · {formatDate(dispute.createdAt)}
        </Text>
        {dispute.resolution ? (
          <Text variant="small">
            Resolution{dispute.outcome ? ` (${humanize(dispute.outcome)})` : ''}: {dispute.resolution}
          </Text>
        ) : (
          <Text variant="small" muted>
            Automated payments are paused while our team reviews this dispute.
          </Text>
        )}
      </View>
    </Card>
  );
}

export function OfferHistory({ versions }: { versions: OfferVersionDTO[] }) {
  return (
    <Card padded={false}>
      {versions.map((v, i) => (
        <View key={v.id} style={{ padding: space.lg, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border, gap: 4 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text variant="bodyStrong">
              Version {v.version} · {v.senderRole === 'business' ? 'Business' : 'Creator'}
            </Text>
            <Text variant="bodyStrong">{formatAED(v.terms.price, { compact: true })}</Text>
          </Row>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text variant="caption" muted>
              {formatDateTime(v.createdAt)}
            </Text>
            <StatusChip label={humanize(v.status)} tone={v.status === 'accepted' ? 'success' : v.status === 'active' ? 'warning' : 'neutral'} />
          </Row>
        </View>
      ))}
    </Card>
  );
}
