import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { useQueryClient } from '@tanstack/react-query';
import { UAE_EMIRATES, creatorProfileSchema, type MeUser, AUDIENCE_GROUPS, AUDIENCE_GROUP_LABELS, type AudienceGroup } from '@cm/shared';
import { api } from '@/api';
import { qk, useConfig, useMyCreatorProfile } from '@/api/queries';
import { useAuth } from '@/auth/AuthProvider';
import { Banner, Button, Checkbox, Field, FieldLabel, LoadingState, OptionGroup, Screen, Text } from '@/components';
import { applyApiErrors, emptyToNull, preparedResolver } from '@/features/forms';
import { ImageUploadField } from '@/features/ImageUploadField';
import { initialsOf } from '@/features/TabHeader';
import { LANGUAGES } from '@/lib/labels';
import { space } from '@/theme';

interface Values {
  displayName: string;
  legalName: string;
  bio: string;
  avatarUploadId: string;
  emirate: string;
  city: string;
  languages: string[];
  categorySlugs: string[];
  availableForWork: boolean;
  audienceGroups: AudienceGroup[];
}

const prepare = (v: Values) => ({ ...emptyToNull(v as unknown as Record<string, unknown>), countryCode: 'AE', languages: v.languages, categorySlugs: v.categorySlugs, audienceGroups: v.audienceGroups });

export default function CreatorProfileForm() {
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const { user, setUser } = useAuth();
  const config = useConfig();
  const existing = useMyCreatorProfile(!!user?.creator);
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, setError, reset, watch, setValue, formState } = useForm<Values>({
    resolver: preparedResolver(creatorProfileSchema, prepare),
    defaultValues: { displayName: user?.fullName ?? '', legalName: '', bio: '', avatarUploadId: '', emirate: 'Dubai', city: 'Dubai', languages: ['English'], categorySlugs: [], availableForWork: true, audienceGroups: [] },
  });

  useEffect(() => {
    const p = existing.data;
    if (!p) return;
    reset({
      displayName: p.displayName, legalName: p.legalName ?? '', bio: p.bio ?? '', avatarUploadId: '', emirate: p.emirate, city: p.city,
      languages: p.languages, categorySlugs: p.categories.map((c) => c.slug), availableForWork: p.availableForWork, audienceGroups: p.audienceGroups,
    });
  }, [existing.data, reset]);

  const submit = handleSubmit(async (parsed) => {
    setFormError(null);
    if (!parsed.avatarUploadId && !existing.data?.avatarUrl) {
      setFormError('A profile photo is required. Businesses need to see who they are working with.');
      return;
    }
    try {
      const me = await api.put<MeUser>('/v1/creator/profile', parsed);
      setUser(me);
      void qc.invalidateQueries({ queryKey: qk.myCreator });
      if (edit) router.back();
      else router.replace('/onboarding/creator');
    } catch (e) {
      setFormError(applyApiErrors(e, setError, ['displayName', 'legalName', 'bio', 'emirate', 'city', 'languages', 'categorySlugs']));
    }
  });

  if (user?.creator && existing.isLoading) {
    return (
      <Screen>
        <LoadingState variant="detail" />
      </Screen>
    );
  }

  return (
    <Screen footer={<Button label={edit ? 'Save changes' : 'Continue'} onPress={submit} loading={formState.isSubmitting} />}>
      <Stack.Screen options={{ title: edit ? 'Profile details' : 'Your creator profile', headerBackVisible: !!edit }} />
      <View style={{ gap: space.lg }}>
        {!edit ? (
          <View style={{ gap: space.xs }}>
            <Text variant="title">How businesses will see you</Text>
            <Text muted>Next you'll add your social accounts, portfolio and packages.</Text>
          </View>
        ) : null}
        {formError ? <Banner tone="danger" body={formError} /> : null}
        <ImageUploadField label="Profile photo (required)" purpose="avatar" currentUrl={existing.data?.avatarUrl} initials={initialsOf(watch('displayName'))} onUploaded={(id) => setValue('avatarUploadId', id ?? '')} />
        <Controller control={control} name="displayName" render={({ field, fieldState }) => <Field label="Display name" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} maxLength={80} />} />
        <Controller
          control={control}
          name="legalName"
          render={({ field, fieldState }) => <Field label="Legal name" optional hint="Used for payouts and permits. Not shown publicly." value={field.value} onChangeText={field.onChange} error={fieldState.error?.message} />}
        />
        <Controller control={control} name="bio" render={({ field, fieldState }) => <Field label="Bio" optional multiline maxLength={600} value={field.value} onChangeText={field.onChange} error={fieldState.error?.message} />} />
        <Controller
          control={control}
          name="categorySlugs"
          render={({ field, fieldState }) => (
            <View style={{ gap: space.sm }}>
              <FieldLabel label="Your niches (up to 5, first is primary)" error={fieldState.error?.message ?? (fieldState.error ? 'Choose at least one niche' : undefined)} />
              {config.data ? (
                <OptionGroup
                  multiple
                  options={config.data.categories.map((c) => ({ value: c.slug, label: c.name }))}
                  value={field.value}
                  onChange={(v) => field.onChange((v as string[]).slice(0, 5))}
                />
              ) : (
                <LoadingState rows={1} />
              )}
            </View>
          )}
        />
        <Controller
          control={control}
          name="emirate"
          render={({ field }) => (
            <View style={{ gap: space.sm }}>
              <FieldLabel label="Emirate" />
              <OptionGroup options={UAE_EMIRATES.map((e) => ({ value: e, label: e }))} value={field.value} onChange={(v) => field.onChange(v)} />
            </View>
          )}
        />
        <Controller control={control} name="city" render={({ field, fieldState }) => <Field label="City" value={field.value} onChangeText={field.onChange} error={fieldState.error?.message} />} />
        <Controller
          control={control}
          name="languages"
          render={({ field }) => (
            <View style={{ gap: space.sm }}>
              <FieldLabel label="Languages you create in" />
              <OptionGroup multiple options={LANGUAGES.map((l) => ({ value: l, label: l }))} value={field.value} onChange={(v) => field.onChange(v)} />
            </View>
          )}
        />
        <Controller
          control={control}
          name="audienceGroups"
          render={({ field }) => (
            <View style={{ gap: space.sm }}>
              <FieldLabel label="Who mostly follows you?" optional />
              <OptionGroup multiple options={AUDIENCE_GROUPS.map((g) => ({ value: g, label: AUDIENCE_GROUP_LABELS[g] }))} value={field.value} onChange={(v) => field.onChange(v)} />
              <Text variant="caption" muted>
                Businesses choose who they want to reach, and we recommend creators whose followers match. Shown on your profile as your own description.
              </Text>
            </View>
          )}
        />
        <Controller
          control={control}
          name="availableForWork"
          render={({ field }) => <Checkbox checked={field.value} onChange={field.onChange} label="Available for new collaborations" />}
        />
      </View>
    </Screen>
  );
}
