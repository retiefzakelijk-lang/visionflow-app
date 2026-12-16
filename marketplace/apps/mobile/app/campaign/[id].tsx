import { useState } from 'react';
import { View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { DELIVERABLE_LABELS, PLATFORM_LABELS, formatAED, minorToMajorString, parseMajorToMinor } from '@cm/shared';
import { api, errorMessage } from '@/api';
import { qk, useCampaign, useMyCreatorProfile } from '@/api/queries';
import { useAuth } from '@/auth/AuthProvider';
import { Avatar, Banner, Button, Card, ErrorState, Field, FieldLabel, KeyValue, LoadingState, OptionGroup, Row, SampleBadge, Screen, Sheet, StatusChip, Text, useToast } from '@/components';
import { formatDate, humanize } from '@/lib/format';
import { screenPadding, space } from '@/theme';

/** Campaign brief detail + apply (spec §8.2, §8.3). */
export default function CampaignDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useCampaign(id);
  const { user } = useAuth();
  const isCreator = user?.role === 'creator';
  const profile = useMyCreatorProfile(isCreator);
  const qc = useQueryClient();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [pitch, setPitch] = useState('');
  const [price, setPrice] = useState('');
  const [availability, setAvailability] = useState('');
  const [packageId, setPackageId] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ pitch?: string; price?: string; form?: string }>({});

  const apply = useMutation({
    mutationFn: () =>
      api.post(`/v1/campaigns/${id}/applications`, {
        pitch: pitch.trim(),
        packageId,
        proposedPrice: parseMajorToMinor(price),
        availability: availability.trim() || null,
        portfolioItemIds: [],
      }),
    onSuccess: () => {
      setOpen(false);
      void qc.invalidateQueries({ queryKey: qk.campaign(id) });
      void qc.invalidateQueries({ queryKey: ['campaigns'] });
      toast('Application sent. The business will review it.');
    },
    onError: (e) => setErrors({ form: errorMessage(e) }),
  });

  const c = q.data;
  return (
    <Screen
      footer={
        c && isCreator ? (
          c.myApplication ? (
            <StatusChip label={`You applied · ${humanize(c.myApplication.status)}`} tone="info" />
          ) : (
            <Button label="Apply to this brief" onPress={() => setOpen(true)} disabled={user?.creator?.status !== 'active'} />
          )
        ) : undefined
      }
    >
      <Stack.Screen options={{ title: 'Campaign brief' }} />
      {q.isLoading ? (
        <LoadingState variant="detail" rows={1} />
      ) : q.isError || !c ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <>
          <Row gap={space.md}>
            <Avatar uri={c.business.avatarUrl} initials={c.business.initials} size={48} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="bodyStrong">{c.business.name}</Text>
              <Row gap={space.xs}>{c.isDemo ? <SampleBadge /> : null}</Row>
            </View>
          </Row>
          <Text variant="title">{c.title}</Text>
          <Text>{c.description}</Text>
          {isCreator && user?.creator?.status !== 'active' ? <Banner tone="info" body="You can apply once your profile is approved." /> : null}
          <Card>
            <KeyValue label="Goal" value={humanize(c.goal)} />
            <KeyValue label="Content" value={`${c.quantity} × ${DELIVERABLE_LABELS[c.deliverableType]}`} />
            <KeyValue label="Platforms" value={c.platforms.map((p) => PLATFORM_LABELS[p]).join(', ')} />
            <KeyValue label="Delivery" value={c.deliveryMode === 'posted' ? 'Posted on your channel' : 'UGC only'} />
            <KeyValue label="Compensation" value={humanize(c.compensationType)} />
            <KeyValue
              label="Budget"
              value={c.budgetMin != null || c.budgetMax != null ? [c.budgetMin, c.budgetMax].filter((x): x is number => x != null).map((x) => formatAED(x, { compact: true })).join(' – ') : 'On request'}
            />
            <KeyValue label="Usage rights" value={c.usageRights} />
            <KeyValue label="Location" value={c.locationDetails ?? c.emirate ?? 'Any'} />
            <KeyValue label="Content deadline" value={`${c.contentDeadlineDays} days after payment`} />
            <KeyValue label="Apply by" value={formatDate(c.applicationDeadline)} last={!c.minFollowers && !c.requiresPermit} />
            {c.minFollowers ? <KeyValue label="Minimum followers" value={c.minFollowers.toLocaleString('en-AE')} last={!c.requiresPermit} /> : null}
            {c.requiresPermit ? <KeyValue label="Permit" value="Verified advertiser permit required" last /> : null}
          </Card>
          <Sheet
            visible={open}
            onClose={() => setOpen(false)}
            title="Apply to this brief"
            footer={
              <Button
                label="Send application"
                style={{ flex: 1 }}
                loading={apply.isPending}
                onPress={() => {
                  const next: typeof errors = {};
                  if (pitch.trim().length < 20) next.pitch = 'Tell the business why you are a good fit (at least 20 characters).';
                  if (!parseMajorToMinor(price)) next.price = 'Enter your price in AED';
                  setErrors(next);
                  if (!Object.keys(next).length) apply.mutate();
                }}
              />
            }
          >
            <View style={{ paddingHorizontal: screenPadding, gap: space.md }}>
              {errors.form ? <Banner tone="danger" body={errors.form} /> : null}
              <Field label="Your pitch" value={pitch} onChangeText={setPitch} multiline maxLength={1000} error={errors.pitch} />
              {profile.data?.packages.length ? (
                <View style={{ gap: space.xs }}>
                  <FieldLabel label="Package" optional />
                  <OptionGroup
                    options={profile.data.packages.filter((p) => !p.archived).map((p) => ({ value: p.id, label: p.title }))}
                    value={packageId}
                    onChange={(v) => {
                      const id2 = v as string;
                      setPackageId(id2);
                      const p = profile.data?.packages.find((x) => x.id === id2);
                      if (p && !price) setPrice(minorToMajorString(p.price));
                    }}
                  />
                </View>
              ) : null}
              <Field label="Proposed price" prefix="AED" value={price} onChangeText={setPrice} keyboardType="decimal-pad" error={errors.price} />
              <Field label="Availability" optional value={availability} onChangeText={setAvailability} placeholder="e.g. Weekends in March" />
            </View>
          </Sheet>
        </>
      )}
    </Screen>
  );
}
