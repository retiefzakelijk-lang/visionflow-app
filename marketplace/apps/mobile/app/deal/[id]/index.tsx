import { initialsOf } from '@/features/TabHeader';
import { useState } from 'react';
import { View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation } from '@tanstack/react-query';
import { ChevronDown, ChevronUp, LifeBuoy, MessageSquare } from 'lucide-react-native';
import { formatAED, type DealDetailDTO } from '@cm/shared';
import { ApiError, api, errorMessage } from '@/api';
import { useConfig, useDeal, useDealActivity, useInvalidateDeal } from '@/api/queries';
import {
  Avatar,
  Banner,
  Button,
  Card,
  ErrorState,
  Field,
  ListRow,
  LoadingState,
  Row,
  SampleBadge,
  SandboxBanner,
  Screen,
  Section,
  Sheet,
  StatusChip,
  Text,
  useConfirm,
  useToast,
  VerifiedBadge,
} from '@/components';
import {
  DisputeCard,
  MetricsSection,
  OfferCard,
  OfferHistory,
  PaymentSection,
  PostLinksSection,
  SubmissionsSection,
} from '@/features/deals/DealSections';
import { TermsSummary } from '@/features/deals/TermsSummary';
import { Timeline } from '@/features/deals/Timeline';
import { dealActionsFor, isFundedOrLater, type DealActionKey } from '@/lib/dealActions';
import { dealTone } from '@/lib/deals';
import { formatDateTime } from '@/lib/format';
import { colors, screenPadding, space } from '@/theme';

/** Deal detail — the operational centre (spec §7.7, §8.5). */
export default function DealDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useDeal(id);
  const config = useConfig();

  if (q.isLoading) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Deal' }} />
        <LoadingState variant="detail" rows={2} />
      </Screen>
    );
  }
  if (q.isError || !q.data) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Deal' }} />
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      </Screen>
    );
  }
  return <DealView deal={q.data} refreshing={q.isRefetching} onRefresh={() => q.refetch()} sandbox={config.data?.paymentMode === 'sandbox'} />;
}

function DealView({ deal, refreshing, onRefresh, sandbox }: { deal: DealDetailDTO; refreshing: boolean; onRefresh: () => void; sandbox: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const invalidate = useInvalidateDeal();
  const [showActivity, setShowActivity] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [reason, setReason] = useState('');
  const activity = useDealActivity(deal.id, showActivity);
  const viewer = deal.viewerRole === 'creator' ? 'creator' : 'business';
  const actions = dealActionsFor(deal);
  const offer = deal.activeOffer;
  const negotiating = deal.status === 'offer_sent' || deal.status === 'counter_offered';

  const act = useMutation({
    mutationFn: async (key: DealActionKey) => {
      switch (key) {
        case 'accept':
          return api.post<DealDetailDTO>(`/v1/deals/${deal.id}/accept`, { offerVersionId: offer!.id });
        case 'decline':
          return api.post<DealDetailDTO>(`/v1/deals/${deal.id}/decline`, { offerVersionId: offer!.id });
        case 'start_work':
          return api.post<DealDetailDTO>(`/v1/deals/${deal.id}/start`);
        case 'withdraw':
          return api.post<DealDetailDTO>(`/v1/deals/${deal.id}/cancel`, { reason: reason.trim() });
        default:
          throw new Error('Unsupported action');
      }
    },
    onSuccess: (fresh, key) => {
      invalidate(deal.id, fresh);
      setWithdrawing(false);
      const msg: Partial<Record<DealActionKey, string>> = {
        accept: viewer === 'business' ? 'Offer accepted. You can now pay to start the deal.' : 'Offer accepted. The business will now complete payment.',
        decline: 'Offer declined.',
        start_work: 'Work started. The business has been told.',
        withdraw: 'Offer withdrawn.',
      };
      toast(msg[key] ?? 'Done');
    },
    onError: (e) => {
      toast(errorMessage(e), 'error');
      onRefresh();
    },
  });

  const run = async (key: DealActionKey) => {
    switch (key) {
      case 'accept': {
        const ok = await confirm({
          title: 'Accept these terms?',
          body:
            viewer === 'business'
              ? `You agree to version ${offer?.version} at ${formatAED(offer?.terms.price ?? 0)}. You'll then be asked to pay through our payment partner.`
              : `You agree to version ${offer?.version}. You'll receive ${formatAED(offer?.quote.creatorPayout ?? 0)} after approval. Work starts once payment is confirmed.`,
          confirmLabel: 'Accept offer',
        });
        if (ok) act.mutate('accept');
        return;
      }
      case 'decline': {
        const ok = await confirm({ title: 'Decline this offer?', body: 'This ends the negotiation. It cannot be undone.', confirmLabel: 'Decline offer', destructive: true });
        if (ok) act.mutate('decline');
        return;
      }
      case 'withdraw':
        setWithdrawing(true);
        return;
      case 'start_work':
        act.mutate('start_work');
        return;
      case 'counter':
        router.push(`/deal/${deal.id}/counter`);
        return;
      case 'pay':
        router.push(`/deal/${deal.id}/checkout`);
        return;
      case 'review':
        router.push(`/deal/${deal.id}/review`);
        return;
      case 'upload':
        router.push(`/deal/${deal.id}/upload`);
        return;
      case 'submit_post':
        router.push(`/deal/${deal.id}/post-link`);
        return;
      case 'review_post':
        router.push(`/deal/${deal.id}/post-review`);
        return;
      case 'add_stats':
        router.push(`/deal/${deal.id}/metrics`);
        return;
      case 'dispute':
        router.push(`/deal/${deal.id}/dispute`);
        return;
      case 'rate':
        router.push(`/deal/${deal.id}/rate`);
        return;
      default:
        return;
    }
  };

  const primary = actions.filter((a) => a.variant !== 'ghost');
  const ghost = actions.filter((a) => a.variant === 'ghost');
  const terms = deal.agreedTerms ?? offer?.terms ?? null;

  return (
    <Screen refreshing={refreshing} onRefresh={onRefresh}>
      <Stack.Screen options={{ title: `Deal ${deal.reference}` }} />
      <Card>
        <View style={{ gap: space.md }}>
          <Row gap={space.md}>
            <Avatar uri={deal.counterpart.avatarUrl} initials={initialsOf(deal.counterpart.name)} size={52} />
            <View style={{ flex: 1, gap: 4 }}>
              <Row gap={space.xs} style={{ flexWrap: 'wrap' }}>
                <Text variant="heading" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {deal.counterpart.name}
                </Text>
                {deal.counterpart.verified ? <VerifiedBadge /> : null}
                {deal.isDemo ? <SampleBadge /> : null}
              </Row>
              <Text variant="small" muted>
                {deal.deliverableSummary}
              </Text>
            </View>
          </Row>
          <Row style={{ justifyContent: 'space-between' }}>
            <StatusChip label={deal.statusLabel} tone={dealTone(deal.status)} />
            <Text variant="title">{formatAED(deal.price, { compact: true })}</Text>
          </Row>
          {deal.deadlineAt ? (
            <Text variant="small" muted>
              Content due {formatDateTime(deal.deadlineAt)}
            </Text>
          ) : null}
        </View>
      </Card>

      <Card tone={deal.needsMyAction ? 'default' : 'muted'} style={deal.needsMyAction ? { borderColor: colors.coral500, borderWidth: 1.5 } : undefined}>
        <View style={{ gap: space.md }}>
          <View style={{ gap: 4 }}>
            <Text variant="caption" color={deal.needsMyAction ? '#B23A26' : colors.textSecondary} style={{ textTransform: 'uppercase', letterSpacing: 0.6 }}>
              {deal.needsMyAction ? 'Your next step' : 'What happens next'}
            </Text>
            <Text variant="heading">{deal.nextStep}</Text>
            <Text variant="small" muted>
              {deal.statusExplanation}
            </Text>
          </View>
          {primary.map((a) => (
            <Button
              key={a.key}
              label={a.label}
              variant={a.variant}
              loading={act.isPending && act.variables === a.key}
              disabled={act.isPending}
              onPress={() => run(a.key)}
              testID={`deal-action-${a.key}`}
            />
          ))}
        </View>
      </Card>

      {viewer === 'creator' && deal.status === 'payout_pending' ? <CashOutCard deal={deal} onDone={(fresh) => invalidate(deal.id, fresh)} /> : null}

      {sandbox && (deal.status === 'accepted_pending_payment' || deal.status === 'payment_pending') ? <SandboxBanner compact /> : null}
      {deal.dispute ? <DisputeCard dispute={deal.dispute} /> : null}

      {negotiating && offer ? (
        <Section title="Current offer" subtitle={offer.senderRole === viewer ? `Waiting for ${deal.counterpart.name} to respond.` : 'Review the terms before you respond.'}>
          <OfferCard offer={offer} viewer={viewer} counterpartName={deal.counterpart.name} />
        </Section>
      ) : null}

      <Section title="Progress">
        <Card>
          <Timeline steps={deal.timeline} />
        </Card>
      </Section>

      {deal.agreedTerms && terms ? (
        <Section title="Agreed brief" subtitle="These terms are fixed. Changes need a new agreement.">
          <Card>
            <TermsSummary terms={terms} />
          </Card>
          {deal.checklist.length ? (
            <Card tone="muted">
              <View style={{ gap: space.xs }}>
                <Text variant="smallStrong">Review checklist</Text>
                {deal.checklist.map((c) => (
                  <Text key={c.key} variant="small">
                    • {c.label}
                  </Text>
                ))}
              </View>
            </Card>
          ) : null}
        </Section>
      ) : null}

      {deal.agreedTerms ? (
        <Section title={viewer === 'creator' ? 'Payment and payout' : 'Payment'}>
          <PaymentSection deal={deal} />
        </Section>
      ) : null}

      {isFundedOrLater(deal.status) || deal.submissions.length ? (
        <Section title="Content">
          <SubmissionsSection submissions={deal.submissions} revisionsUsed={deal.revisionsUsed} revisionsIncluded={deal.revisionsIncluded} viewer={deal.viewerRole} />
        </Section>
      ) : null}

      {deal.deliveryMode === 'posted' && (deal.postLinks.length || isFundedOrLater(deal.status)) ? (
        <Section title="Live post">
          <PostLinksSection links={deal.postLinks} />
        </Section>
      ) : null}

      {deal.deliveryMode === 'posted' && isFundedOrLater(deal.status) ? (
        <Section title="Stats" subtitle="Every figure shows its source.">
          <MetricsSection metrics={deal.metrics} />
        </Section>
      ) : null}

      {deal.offerVersions.length ? (
        <Section title="Offer history" subtitle="Each version is kept unchanged.">
          <OfferHistory versions={deal.offerVersions} />
        </Section>
      ) : null}

      <Card padded={false}>
        <ListRow icon={MessageSquare} label={`Message ${deal.counterpart.name}`} onPress={() => router.push({ pathname: "/messages/[id]", params: { id: deal.conversationId!, title: deal.counterpart.name, dealId: deal.id } })} />
        <ListRow icon={LifeBuoy} label="Get help with this deal" onPress={() => router.push({ pathname: '/support/new', params: { dealId: deal.id, reference: deal.reference } })} />
        <ListRow
          icon={showActivity ? ChevronUp : ChevronDown}
          label={showActivity ? 'Hide activity history' : 'Show activity history'}
          onPress={() => setShowActivity((v) => !v)}
          trailing={<View />}
        />
        {showActivity ? (
          <View style={{ paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.md }}>
            {activity.isLoading ? (
              <LoadingState rows={1} />
            ) : activity.isError ? (
              <Banner tone="danger" body={errorMessage(activity.error)} />
            ) : (
              (activity.data ?? []).map((e) => (
                <View key={e.id} style={{ gap: 2 }}>
                  <Text variant="small">{e.description}</Text>
                  <Text variant="caption" muted>
                    {formatDateTime(e.createdAt)} · {e.actorRole}
                  </Text>
                </View>
              ))
            )}
          </View>
        ) : null}
      </Card>

      {ghost.map((a) => (
        <Button key={a.key} label={a.label} variant="ghost" onPress={() => run(a.key)} />
      ))}

      <Sheet
        visible={withdrawing}
        onClose={() => setWithdrawing(false)}
        title="Withdraw this offer?"
        footer={
          <Button
            label="Withdraw offer"
            variant="destructive"
            style={{ flex: 1 }}
            disabled={reason.trim().length < 3}
            loading={act.isPending}
            onPress={() => act.mutate('withdraw')}
          />
        }
      >
        <View style={{ paddingHorizontal: screenPadding, gap: space.md }}>
          <Text muted>The deal will be cancelled. {deal.counterpart.name} will be told. This cannot be undone.</Text>
          <Field label="Reason" value={reason} onChangeText={setReason} multiline maxLength={500} hint="Shared with the other party." />
        </View>
      </Sheet>
    </Screen>
  );
}

/** Creator cash out (after the hold). The amount comes from the server's fee snapshot. */
function CashOutCard({ deal, onDone }: { deal: DealDetailDTO; onDone: (fresh: DealDetailDTO) => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const router = useRouter();
  const amount = deal.quote?.creatorPayout ?? 0;
  const cashOut = useMutation({
    mutationFn: () => api.post<DealDetailDTO>(`/v1/deals/${deal.id}/cash-out`),
    onSuccess: (fresh) => {
      onDone(fresh);
      toast('Cash out started. Our payment partner sends it to your bank account.');
    },
    onError: (e) => {
      toast(errorMessage(e), 'error');
      // Identity not verified yet: take the creator to the screen where they can fix it.
      if (e instanceof ApiError && e.code.startsWith('IDENTITY_VERIFICATION')) router.push('/legal');
    },
  });
  return (
    <Card>
      <View style={{ gap: space.md }}>
        <View style={{ gap: 4 }}>
          <Text variant="caption" muted style={{ textTransform: 'uppercase', letterSpacing: 0.6 }}>
            Your earnings
          </Text>
          <Text variant="title">{formatAED(amount)}</Text>
          {deal.canCashOut ? (
            <Text variant="small" color={colors.success}>
              Cash out available
            </Text>
          ) : (
            <Text variant="small" muted testID="cash-out-hold">
              Not ready for cash out yet{deal.payoutAvailableAt ? ` · available from ${formatDateTime(deal.payoutAvailableAt)}` : ''}
            </Text>
          )}
        </View>
        <Button
          label="Cash out to bank"
          disabled={!deal.canCashOut || cashOut.isPending}
          loading={cashOut.isPending}
          testID="cash-out"
          onPress={async () => {
            const ok = await confirm({
              title: `Cash out ${formatAED(amount)}?`,
              body: 'Our payment partner sends it to the bank account you set up for payouts. Banks usually take 1 to 3 working days.',
              confirmLabel: 'Cash out',
            });
            if (ok) cashOut.mutate();
          }}
        />
      </View>
    </Card>
  );
}
