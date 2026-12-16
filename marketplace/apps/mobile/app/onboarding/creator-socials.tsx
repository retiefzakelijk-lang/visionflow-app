import { useState } from 'react';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react-native';
import { PLATFORMS, PLATFORM_LABELS, socialAccountSchema, type MyCreatorProfileDTO, type Platform } from '@cm/shared';
import { api, errorMessage } from '@/api';
import { qk, useMyCreatorProfile } from '@/api/queries';
import { Banner, Button, Card, ErrorState, Field, FieldLabel, LoadingState, OptionGroup, Row, Screen, Section, Text, useConfirm, useToast } from '@/components';
import { UploadList } from '@/features/content/UploadList';
import { useUploadQueue } from '@/features/content/useUploadQueue';
import { SocialAccountCard } from '@/features/creators/SocialAccountCard';
import { applyApiErrors, preparedResolver } from '@/features/forms';
import { space } from '@/theme';

interface Values {
  platform: Platform;
  handle: string;
  profileUrl: string;
  followers: string;
  avgViews: string;
  avgLikes: string;
  avgComments: string;
  uaePercent: string;
  evidenceUploadId: string;
}

const int = (s: string) => {
  const t = s.replace(/[,\s]/g, '');
  if (!t) return null;
  return /^\d+$/.test(t) ? Number(t) : -1;
};
const prepare = (v: Values) => {
  const pct = v.uaePercent.trim() ? Number(v.uaePercent.replace('%', '')) : null;
  return {
    platform: v.platform,
    handle: v.handle,
    profileUrl: v.profileUrl.trim(),
    followers: int(v.followers) ?? undefined,
    avgViews: int(v.avgViews),
    avgLikes: int(v.avgLikes),
    avgComments: int(v.avgComments),
    uaeAudienceBps: pct == null ? null : Number.isFinite(pct) ? Math.round(pct * 100) : -1,
    evidenceUploadId: v.evidenceUploadId || null,
  };
};

const PROFILE_URL: Record<Platform, string> = {
  instagram: 'https://instagram.com/',
  tiktok: 'https://www.tiktok.com/@',
  youtube: 'https://www.youtube.com/@',
};

const blank = (platform: Platform): Values => ({ platform, handle: '', profileUrl: '', followers: '', avgViews: '', avgLikes: '', avgComments: '', uaePercent: '', evidenceUploadId: '' });

export default function CreatorSocials() {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const q = useMyCreatorProfile();
  const evidence = useUploadQueue('metrics_evidence', { max: 1 });
  const [formError, setFormError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const { control, handleSubmit, setError, reset, setValue, getValues, formState } = useForm<Values>({
    resolver: preparedResolver(socialAccountSchema, prepare),
    defaultValues: blank('instagram'),
  });

  const startEdit = (platform: Platform) => {
    const a = q.data?.socialAccounts.find((s) => s.platform === platform);
    reset(
      a
        ? {
            platform,
            handle: a.handle,
            profileUrl: a.profileUrl,
            followers: String(a.followers),
            avgViews: a.avgViews != null ? String(a.avgViews) : '',
            avgLikes: a.avgLikes != null ? String(a.avgLikes) : '',
            avgComments: a.avgComments != null ? String(a.avgComments) : '',
            uaePercent: a.uaeAudienceBps != null ? String(a.uaeAudienceBps / 100) : '',
            evidenceUploadId: '',
          }
        : blank(platform),
    );
    evidence.reset();
    setFormError(null);
    setOpen(true);
  };

  const save = handleSubmit(async (parsed) => {
    setFormError(null);
    try {
      const body = { ...(parsed as object), evidenceUploadId: evidence.uploadIds[0] ?? null };
      const profile = await api.put<MyCreatorProfileDTO>('/v1/creator/social-accounts', body);
      qc.setQueryData(qk.myCreator, profile);
      toast('Account saved');
      setOpen(false);
    } catch (e) {
      setFormError(applyApiErrors(e, setError, ['platform', 'handle', 'profileUrl', 'followers', 'avgViews', 'avgLikes', 'avgComments', 'evidenceUploadId'], { uaeAudienceBps: 'uaePercent' }));
    }
  });

  const remove = async (id: string, label: string) => {
    if (!(await confirm({ title: `Remove ${label}?`, body: 'Its numbers will no longer show on your profile.', confirmLabel: 'Remove', destructive: true }))) return;
    try {
      const profile = await api.del<MyCreatorProfileDTO>(`/v1/creator/social-accounts/${id}`);
      if (profile) qc.setQueryData(qk.myCreator, profile);
      else void q.refetch();
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };

  const numField = (name: keyof Values, label: string, hint?: string) => (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field label={label} optional={name !== 'followers'} keyboardType="number-pad" value={field.value} onChangeText={field.onChange} error={fieldState.error ? 'Enter a whole number' : undefined} hint={hint} />
      )}
    />
  );

  return (
    <Screen
      footer={
        open ? (
          <Row gap={space.sm}>
            <Button label="Cancel" variant="secondary" onPress={() => setOpen(false)} style={{ flex: 1 }} />
            <Button label="Save account" onPress={save} loading={formState.isSubmitting} disabled={evidence.busy} style={{ flex: 2 }} />
          </Row>
        ) : undefined
      }
    >
      <Stack.Screen options={{ title: 'Social accounts' }} />
      {q.isLoading ? (
        <LoadingState />
      ) : q.isError || !q.data ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : open ? (
        <View style={{ gap: space.lg }}>
          <Text variant="title">{PLATFORM_LABELS[getValues('platform')]}</Text>
          <Banner tone="info" body="These numbers are shown to businesses as creator-submitted. Add a screenshot of your insights so our team can verify them." />
          {formError ? <Banner tone="danger" body={formError} /> : null}
          <Controller
            control={control}
            name="platform"
            render={({ field }) => (
              <View style={{ gap: space.sm }}>
                <FieldLabel label="Platform" />
                <OptionGroup options={PLATFORMS.map((p) => ({ value: p, label: PLATFORM_LABELS[p] }))} value={field.value} onChange={(v) => field.onChange(v)} />
              </View>
            )}
          />
          <Controller
            control={control}
            name="handle"
            render={({ field, fieldState }) => (
              <Field
                label="Handle"
                prefix="@"
                autoCapitalize="none"
                autoCorrect={false}
                value={field.value}
                onChangeText={(t) => {
                  field.onChange(t);
                  if (!getValues('profileUrl') || getValues('profileUrl').startsWith(PROFILE_URL[getValues('platform')]))
                    setValue('profileUrl', t ? `${PROFILE_URL[getValues('platform')]}${t.replace(/^@/, '')}` : '');
                }}
                error={fieldState.error?.message}
              />
            )}
          />
          <Controller
            control={control}
            name="profileUrl"
            render={({ field, fieldState }) => <Field label="Profile link" autoCapitalize="none" keyboardType="url" value={field.value} onChangeText={field.onChange} error={fieldState.error ? 'Enter a full link starting with https://' : undefined} />}
          />
          {numField('followers', 'Followers')}
          {numField('avgViews', 'Average views per post', 'Last 30 days')}
          <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>{numField('avgLikes', 'Avg likes')}</View>
            <View style={{ flex: 1 }}>{numField('avgComments', 'Avg comments')}</View>
          </Row>
          <Controller
            control={control}
            name="uaePercent"
            render={({ field, fieldState }) => (
              <Field label="Audience in the UAE" optional suffix="%" keyboardType="decimal-pad" value={field.value} onChangeText={field.onChange} error={fieldState.error ? 'Enter a percentage from 0 to 100' : undefined} hint="From your audience insights" />
            )}
          />
          <View style={{ gap: space.sm }}>
            <FieldLabel label="Insights screenshot" optional />
            <UploadList items={evidence.items} onRetry={evidence.retry} onRemove={evidence.remove} error={evidence.pickError} />
            {evidence.items.length === 0 ? <Button label="Add screenshot" variant="secondary" size="sm" onPress={() => evidence.pick('images')} style={{ alignSelf: 'flex-start' }} /> : null}
          </View>
        </View>
      ) : (
        <View style={{ gap: space.lg }}>
          <Text muted>Add each platform you create on. Businesses see your followers and average views next to the source of the numbers.</Text>
          {q.data.socialAccounts.length ? (
            <Section title="Your accounts">
              {q.data.socialAccounts.map((a) => (
                <View key={a.id} style={{ gap: space.sm }}>
                  <SocialAccountCard account={a} />
                  <Row gap={space.sm}>
                    <Button label="Update numbers" variant="secondary" size="sm" onPress={() => startEdit(a.platform)} />
                    <Button label="Remove" variant="ghost" size="sm" icon={Trash2} onPress={() => remove(a.id, PLATFORM_LABELS[a.platform])} />
                  </Row>
                </View>
              ))}
            </Section>
          ) : null}
          <Card tone="muted">
            <View style={{ gap: space.sm }}>
              <Text variant="bodyStrong">Add an account</Text>
              <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
                {PLATFORMS.filter((p) => !q.data!.socialAccounts.some((s) => s.platform === p)).map((p) => (
                  <Button key={p} label={PLATFORM_LABELS[p]} variant="secondary" size="sm" onPress={() => startEdit(p)} />
                ))}
              </Row>
            </View>
          </Card>
        </View>
      )}
    </Screen>
  );
}
