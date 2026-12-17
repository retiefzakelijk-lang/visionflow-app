import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Check, History, Search } from 'lucide-react-native';
import {
  PLATFORMS,
  PLATFORM_LABELS,
  TARGET_MARKETS,
  TARGET_MARKET_LABELS,
  formatAED,
  minorToMajorString,
  parseMajorToMinor,
  type MatchCreatorsDTO,
  type MatchedCreator,
  type Platform,
  type TargetMarket,
} from '@cm/shared';
import { api } from '@/api';
import { useRecentMatchRequests } from '@/api/queries';
import { Avatar, Banner, Button, Card, EmptyState, ErrorState, Field, FieldLabel, ListRow, OptionGroup, Row, SampleBadge, Screen, StatusChip, Text, VerifiedBadge } from '@/components';
import { placeLabel } from '@/features/creators/CreatorCard';
import { formatCompactNumber, formatPercentBps } from '@/lib/format';
import { colors, radius, space } from '@/theme';

const COUNTS = ['1', '3', '5', '10'] as const;
const MARKET_SHORT: Record<TargetMarket, string> = { locals: 'locals', expats: 'expats', tourists: 'tourists and visitors', everyone: 'everyone' };

function ScoreBar({ score }: { score: number }) {
  return (
    <Row gap={space.md} accessibilityLabel={`${score} percent match`}>
      <View style={[styles.track, { flex: 1 }]}>
        <View style={[styles.fill, { width: `${score}%`, backgroundColor: score >= 70 ? colors.success : score >= 45 ? colors.warning : colors.borderStrong }]} />
      </View>
      <Text variant="bodyStrong" color={colors.navy900}>
        {score}% match
      </Text>
    </Row>
  );
}

function MatchCard({ rank, m, inPlan, onProfile, onOffer }: { rank: number; m: MatchedCreator; inPlan: boolean; onProfile: () => void; onOffer: () => void }) {
  const c = m.creator;
  return (
    <Card testID="match-card">
      <View style={{ gap: space.md }}>
        <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
          <View style={styles.rank}>
            <Text variant="smallStrong" color={colors.textInverse}>
              {rank}
            </Text>
          </View>
          <Avatar uri={c.avatarUrl} initials={c.initials} size={48} />
          <View style={{ flex: 1, gap: 2 }}>
            <Row gap={space.xs} style={{ flexWrap: 'wrap' }}>
              <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
                {c.displayName}
              </Text>
              {c.profileVerified ? <VerifiedBadge /> : null}
              {c.isDemo ? <SampleBadge /> : null}
              {inPlan ? <StatusChip label="In your plan" tone="success" /> : null}
            </Row>
            <Text variant="small" muted numberOfLines={1}>
              {c.primaryCategory?.name ?? 'Creator'} · {placeLabel(c.city, c.emirate)}
            </Text>
            <Text variant="caption" muted numberOfLines={1}>
              {formatCompactNumber(c.followers)} followers · {formatPercentBps(c.engagementBps)} engagement
            </Text>
          </View>
        </Row>
        <ScoreBar score={m.score} />
        <View style={{ gap: space.xs }}>
          {m.reasons.map((r) => (
            <Row key={r} gap={space.sm} style={{ alignItems: 'flex-start' }}>
              <Check size={16} color={colors.success} style={{ marginTop: 2 }} />
              <Text variant="small" style={{ flex: 1 }}>
                {r}
              </Text>
            </Row>
          ))}
          {m.cautions.map((r) => (
            <Row key={r} gap={space.sm} style={{ alignItems: 'flex-start' }}>
              <AlertCircle size={16} color={colors.warning} style={{ marginTop: 2 }} />
              <Text variant="small" muted style={{ flex: 1 }}>
                {r}
              </Text>
            </Row>
          ))}
        </View>
        {m.suggestedPackage ? (
          <Row style={styles.pkg} gap={space.md}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="caption" muted>
                Suggested package
              </Text>
              <Text variant="small" numberOfLines={1}>
                {m.suggestedPackage.title}
              </Text>
            </View>
            <Text variant="bodyStrong">{formatAED(m.suggestedPackage.price, { compact: true })}</Text>
          </Row>
        ) : null}
        <Row gap={space.sm}>
          <Button label="View profile" variant="secondary" size="sm" style={{ flex: 1 }} onPress={onProfile} />
          <Button label="Send offer" size="sm" style={{ flex: 1 }} onPress={onOffer} disabled={!c.availableForWork} />
        </Row>
      </View>
    </Card>
  );
}

/** Match assistant: describe the post, set a budget and a target market, get the ten best-fitting creators. */
export default function MatchAssistant() {
  const router = useRouter();
  const [brief, setBrief] = useState('');
  const [budget, setBudget] = useState('');
  const [count, setCount] = useState<(typeof COUNTS)[number]>('1');
  const [market, setMarket] = useState<TargetMarket>('everyone');
  const [platform, setPlatform] = useState<Platform | 'any'>('any');
  const [errors, setErrors] = useState<{ brief?: string; budget?: string }>({});

  const qc = useQueryClient();
  const recent = useRecentMatchRequests();
  const find = useMutation({
    mutationFn: (body: object) => api.post<MatchCreatorsDTO>('/v1/match/creators', body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['match', 'requests'] }),
  });
  const r = find.data;
  const planned = new Set(r?.plan?.picks.map((p) => p.creatorId));
  const nameOf = (id: string) => r?.matches.find((m) => m.creator.id === id)?.creator.displayName ?? '';

  const submit = () => {
    const next: typeof errors = {};
    if (brief.trim().length < 3) next.brief = 'Tell us what you are promoting';
    const fils = budget.trim() ? parseMajorToMinor(budget) : null;
    if (budget.trim() && (!fils || fils <= 0)) next.budget = 'Enter an amount in AED';
    setErrors(next);
    if (next.brief || next.budget) return;
    find.mutate({ brief: brief.trim(), budget: fils, creators: Number(count), targetMarket: market, platform: platform === 'any' ? null : platform });
  };

  return (
    <Screen testID="match-screen">
      <Stack.Screen options={{ title: 'Find my match' }} />
      <View style={{ gap: space.xl }}>
        <View style={{ gap: space.xs }}>
          <Text variant="title">Tell us about the post</Text>
          <Text muted>We compare every active creator with your brief and show the ten that fit best, with the reasons.</Text>
        </View>
        <Field
          label="What are you promoting?"
          placeholder="We are launching a new pistachio dessert next week"
          value={brief}
          onChangeText={setBrief}
          error={errors.brief}
          multiline
          maxLength={600}
          testID="match-brief"
        />
        <Field label="Total budget" optional prefix="AED" keyboardType="decimal-pad" value={budget} onChangeText={setBudget} error={errors.budget} hint="The full price you pay. The platform fee is included in it." testID="match-budget" />
        <View style={{ gap: space.sm }}>
          <FieldLabel label="How many influencers with that budget?" />
          <OptionGroup options={COUNTS.map((n) => ({ value: n, label: n }))} value={count} onChange={(v) => setCount(v as (typeof COUNTS)[number])} />
        </View>
        <View style={{ gap: space.sm }}>
          <FieldLabel label="Who do you want to reach?" />
          <OptionGroup options={TARGET_MARKETS.map((t) => ({ value: t, label: TARGET_MARKET_LABELS[t] }))} value={market} onChange={(v) => setMarket(v as TargetMarket)} />
        </View>
        <View style={{ gap: space.sm }}>
          <FieldLabel label="Platform" optional />
          <OptionGroup
            options={[{ value: 'any' as const, label: 'Any' }, ...PLATFORMS.map((p) => ({ value: p, label: PLATFORM_LABELS[p] }))]}
            value={platform}
            onChange={(v) => setPlatform(v as Platform | 'any')}
          />
        </View>
        <Button label={r ? 'Search again' : 'Find my influencers'} icon={Search} onPress={submit} loading={find.isPending} testID="match-submit" />

        {!r && !find.isPending && recent.data?.items.length ? (
          <View style={{ gap: space.sm }} testID="recent-searches">
            <Text variant="smallStrong">Recent searches</Text>
            <Card padded={false}>
              {recent.data.items.map((q) => (
                <ListRow
                  key={q.id}
                  icon={History}
                  label={q.brief}
                  detail={[q.budget != null ? formatAED(q.budget, { compact: true }) : 'No budget', `${q.creators} influencer${q.creators === 1 ? '' : 's'}`, TARGET_MARKET_LABELS[q.targetMarket]].join(' · ')}
                  onPress={() => {
                    setBrief(q.brief);
                    setBudget(q.budget != null ? minorToMajorString(q.budget) : '');
                    setCount((COUNTS as readonly string[]).includes(String(q.creators)) ? (String(q.creators) as (typeof COUNTS)[number]) : '1');
                    setMarket(q.targetMarket);
                    setPlatform(q.platform ?? 'any');
                    setErrors({});
                    find.mutate({ brief: q.brief, budget: q.budget, creators: q.creators, targetMarket: q.targetMarket, platform: q.platform });
                  }}
                />
              ))}
            </Card>
          </View>
        ) : null}

        {find.isError ? <ErrorState error={find.error} onRetry={submit} title="We could not run the search" /> : null}

        {r && !find.isPending ? (
          <View style={{ gap: space.md }} testID="match-results">
            <View style={{ gap: space.xs }}>
              <Text variant="heading" accessibilityRole="header">
                {r.matches.length ? `Your top ${r.matches.length}` : 'No good matches'}
              </Text>
              <Text variant="small" muted>
                {[
                  r.understood.categories.length ? `${r.understood.categories.map((c) => c.name).join(' and ')} creators` : 'Creators in any niche',
                  r.understood.targetMarket !== 'everyone' ? `followers mostly ${MARKET_SHORT[r.understood.targetMarket]}` : null,
                  r.understood.platform ? `on ${PLATFORM_LABELS[r.understood.platform]}` : null,
                  r.understood.budgetPerCreator != null ? `up to ${formatAED(r.understood.budgetPerCreator, { compact: true })} each` : null,
                ]
                  .filter(Boolean)
                  .join(', ')}
                . {r.considered} creators compared.
              </Text>
            </View>
            {r.plan ? (
              <Card tone="navy" testID="match-plan">
                <View style={{ gap: space.sm }}>
                  <Text variant="caption" color="#C9D3DD" style={{ textTransform: 'uppercase', letterSpacing: 0.6 }}>
                    Suggested plan
                  </Text>
                  <Text variant="heading" color={colors.textInverse}>
                    {r.plan.picks.length} influencer{r.plan.picks.length === 1 ? '' : 's'} for {formatAED(r.plan.total, { compact: true })}
                  </Text>
                  {r.plan.picks.map((p) => (
                    <Row key={p.creatorId} style={{ justifyContent: 'space-between' }} gap={space.md}>
                      <Text variant="small" color={colors.textInverse} style={{ flex: 1 }} numberOfLines={1}>
                        {nameOf(p.creatorId)}
                      </Text>
                      <Text variant="smallStrong" color={colors.textInverse}>
                        {formatAED(p.price, { compact: true })}
                      </Text>
                    </Row>
                  ))}
                  <Text variant="small" color="#C9D3DD">
                    {formatAED(r.plan.budget - r.plan.total, { compact: true })} of your {formatAED(r.plan.budget, { compact: true })} budget left.
                    {r.plan.picks.length < r.plan.wanted ? ` The budget covers ${r.plan.picks.length} of the ${r.plan.wanted} you asked for.` : ''} Prices are each creator's listed package; you can still negotiate. Send each one an offer below.
                  </Text>
                </View>
              </Card>
            ) : null}
            {r.matches.length ? (
              r.matches.map((m, i) => (
                <MatchCard
                  key={m.creator.id}
                  rank={i + 1}
                  m={m}
                  inPlan={planned.has(m.creator.id)}
                  onProfile={() => router.push(`/creator/${m.creator.id}`)}
                  onOffer={() => router.push({ pathname: '/offer/new', params: { creatorId: m.creator.id, packageId: m.suggestedPackage?.id ?? '' } })}
                />
              ))
            ) : (
              <EmptyState icon={Search} title="Nobody fits this brief yet" body="Try a higher budget, a wider target market or any platform." />
            )}
            <Banner
              tone="neutral"
              body={`${r.method === 'ai_assisted' ? 'An AI model helped read your brief. ' : ''}The ranking follows fixed rules: what the creator posts, who follows them, price, and engagement. Audience and engagement figures are creator-submitted unless marked verified. A match score shows fit with your brief, not a promise of results.`}
            />
          </View>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  rank: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.navy900, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.navy100, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  pkg: { backgroundColor: colors.surfaceMuted, borderRadius: radius.md, padding: space.md, alignItems: 'center' },
});
