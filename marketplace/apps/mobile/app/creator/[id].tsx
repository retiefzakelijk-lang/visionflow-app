import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Flag, Heart, MapPin, ShieldCheck, Star } from 'lucide-react-native';
import { AUDIENCE_GROUP_LABELS, type CreatorProfileDTO } from '@cm/shared';
import { api, errorMessage } from '@/api';
import { qk, useCreator } from '@/api/queries';
import { useAuth } from '@/auth/AuthProvider';
import {
  Avatar,
  Banner,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  LoadingState,
  Row,
  SampleBadge,
  Screen,
  Section,
  Sheet,
  StatusChip,
  Stars,
  Text,
  useToast,
  VerifiedBadge,
} from '@/components';
import { MediaViewer, Thumb } from '@/features/content/MediaView';
import { placeLabel } from '@/features/creators/CreatorCard';
import { PackageCard } from '@/features/creators/PackageCard';
import { SocialAccountCard } from '@/features/creators/SocialAccountCard';
import { formatDate } from '@/lib/format';
import { colors, screenPadding, space } from '@/theme';

export default function CreatorProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const { user } = useAuth();
  const isBusiness = user?.role === 'business';
  const q = useCreator(id);
  const { width } = useWindowDimensions();
  const [viewer, setViewer] = useState<{ uri: string | null; mimeType: string; caption?: string | null } | null>(null);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState('');

  const save = useMutation({
    mutationFn: async (saved: boolean) => {
      if (saved) await api.del(`/v1/saved-creators/${id}`);
      else await api.put(`/v1/saved-creators/${id}`);
      return !saved;
    },
    onSuccess: (nowSaved) => {
      qc.setQueryData<CreatorProfileDTO>(qk.creator(id), (old) => (old ? { ...old, saved: nowSaved } : old));
      void qc.invalidateQueries({ queryKey: qk.saved });
      toast(nowSaved ? 'Saved to your list' : 'Removed from your list');
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  });

  const report = useMutation({
    mutationFn: () => api.post<{ message: string }>('/v1/reports', { targetType: 'creator_profile', targetId: id, reason: reason.trim() }),
    onSuccess: (r) => {
      setReporting(false);
      setReason('');
      toast(r.message ?? 'Thanks. Our team will review this report.');
    },
  });

  const c = q.data;
  const thumb = Math.floor((Math.min(width, 520) - screenPadding * 2 - space.sm * 2) / 3);
  const firstPackage = c?.packages.find((p) => !p.archived);

  return (
    <Screen
      refreshing={q.isRefetching}
      onRefresh={() => q.refetch()}
      footer={
        c && isBusiness ? (
          <Button
            label="Send offer"
            disabled={!firstPackage}
            onPress={() => router.push({ pathname: '/offer/new', params: { creatorId: c.id, packageId: firstPackage?.id ?? '' } })}
          />
        ) : undefined
      }
    >
      <Stack.Screen
        options={{
          title: c?.displayName ?? 'Creator',
          headerRight: () =>
            c && isBusiness ? (
              <IconButton
                icon={Heart}
                label={c.saved ? 'Remove from saved creators' : 'Save creator'}
                color={c.saved ? colors.coral500 : colors.navy900}
                onPress={() => save.mutate(c.saved)}
              />
            ) : null,
        }}
      />
      {q.isLoading ? (
        <LoadingState variant="detail" rows={2} />
      ) : q.isError || !c ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <>
          <Card>
            <View style={{ gap: space.md }}>
              <Row gap={space.lg} style={{ alignItems: 'flex-start' }}>
                <Avatar uri={c.avatarUrl} initials={c.initials} size={80} label={`${c.displayName} profile photo`} />
                <View style={{ flex: 1, gap: space.xs }}>
                  <Text variant="title">{c.displayName}</Text>
                  <Row gap={space.xs} style={{ flexWrap: 'wrap' }}>
                    {c.profileVerified ? <VerifiedBadge label="Verified profile" /> : null}
                    {c.isDemo ? <SampleBadge /> : null}
                    {c.availableForWork ? <StatusChip label="Available for work" tone="success" /> : <StatusChip label="Not taking work" />}
                  </Row>
                  <Row gap={space.xs}>
                    <MapPin size={14} color={colors.textSecondary} />
                    <Text variant="small" muted>
                      {placeLabel(c.city, c.emirate)}
                    </Text>
                  </Row>
                </View>
              </Row>
              <Text variant="small" color={colors.navy800}>
                {c.categories.map((x) => x.name).join(' · ')}
              </Text>
              {c.bio ? <Text variant="body">{c.bio}</Text> : null}
              {c.languages.length ? (
                <Text variant="small" muted>
                  Speaks {c.languages.join(', ')}
                </Text>
              ) : null}
              {c.audienceGroups.length ? (
                <Text variant="small" muted>
                  Followers mostly {c.audienceGroups.map((g) => AUDIENCE_GROUP_LABELS[g].toLowerCase()).join(' and ')} (as described by the creator)
                </Text>
              ) : null}
              {c.rating.count > 0 ? (
                <Row gap={space.sm}>
                  <Stars value={Math.round(c.rating.average ?? 0)} size={16} />
                  <Text variant="smallStrong">
                    {(c.rating.average ?? 0).toFixed(1)} · {c.rating.count} review{c.rating.count === 1 ? '' : 's'}
                  </Text>
                </Row>
              ) : null}
            </View>
          </Card>

          <Section title="Audience snapshot" subtitle="Each figure shows where it came from.">
            {c.socialAccounts.length ? (
              c.socialAccounts.map((a) => <SocialAccountCard key={a.id} account={a} />)
            ) : (
              <EmptyState title="No social accounts yet" body="This creator has not added platform metrics." />
            )}
          </Section>

          <Section title="Portfolio">
            {c.portfolio.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                {c.portfolio.map((p, i) => (
                  <Thumb
                    key={p.id}
                    uri={p.url}
                    isVideo={p.format === 'video'}
                    size={thumb}
                    label={p.caption ?? `Portfolio item ${i + 1}`}
                    onPress={() => setViewer({ uri: p.url, mimeType: p.format === 'video' ? 'video/mp4' : 'image/jpeg', caption: p.caption })}
                  />
                ))}
              </View>
            ) : (
              <Text muted>No portfolio items yet.</Text>
            )}
          </Section>

          <Section title="Packages" subtitle="Exact prices in AED. Platform fees are shown before you pay.">
            {c.packages.filter((p) => !p.archived).length ? (
              c.packages
                .filter((p) => !p.archived)
                .map((p) => (
                  <PackageCard
                    key={p.id}
                    pkg={p}
                    onRequest={isBusiness ? () => router.push({ pathname: '/offer/new', params: { creatorId: c.id, packageId: p.id } }) : undefined}
                  />
                ))
            ) : (
              <Text muted>This creator has no packages yet.</Text>
            )}
          </Section>

          {c.permit?.status === 'verified' ? (
            <Banner
              tone="success"
              icon={ShieldCheck}
              title="Advertiser permit verified by our team"
              body={c.permit.expiresOn ? `Valid until ${formatDate(c.permit.expiresOn)}` : undefined}
            />
          ) : null}

          <Section title="Reviews" subtitle="From completed deals only.">
            {c.reviews.length ? (
              c.reviews.map((r) => (
                <Card key={r.id}>
                  <View style={{ gap: space.xs }}>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <Text variant="bodyStrong">{r.businessName}</Text>
                      <Stars value={r.stars} size={14} />
                    </Row>
                    {r.comment ? <Text variant="body">{r.comment}</Text> : null}
                    <Text variant="caption" muted>
                      {formatDate(r.createdAt)}
                    </Text>
                  </View>
                </Card>
              ))
            ) : (
              <EmptyState icon={Star} title="No reviews yet" body="Reviews appear after completed deals." />
            )}
          </Section>

          {isBusiness ? <Button label="Report profile" icon={Flag} variant="ghost" onPress={() => setReporting(true)} /> : null}
          <MediaViewer item={viewer} onClose={() => setViewer(null)} />
          <Sheet
            visible={reporting}
            onClose={() => setReporting(false)}
            title="Report this profile"
            footer={
              <Button
                label="Send report"
                style={{ flex: 1 }}
                loading={report.isPending}
                disabled={reason.trim().length < 5}
                onPress={() => report.mutate()}
              />
            }
          >
            <View style={{ paddingHorizontal: screenPadding, gap: space.md }}>
              <Text muted>Tell us what is wrong. Our team reviews every report. The creator is not told who reported them.</Text>
              {report.isError ? <Banner tone="danger" body={errorMessage(report.error)} /> : null}
              <Field label="Reason" value={reason} onChangeText={setReason} multiline maxLength={500} hint="At least 5 characters." />
            </View>
          </Sheet>
        </>
      )}
    </Screen>
  );
}
