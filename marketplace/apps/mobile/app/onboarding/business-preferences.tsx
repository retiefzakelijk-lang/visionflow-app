import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { useQueryClient } from '@tanstack/react-query';
import { MARKETING_GOALS, PLATFORMS, PLATFORM_LABELS, TARGET_MARKETS, TARGET_MARKET_LABELS, UAE_EMIRATES, businessPreferencesSchema, minorToMajorString, parseMajorToMinor, type MarketingGoal, type MeUser, type Platform, type TargetMarket } from '@cm/shared';
import { api } from '@/api';
import { qk, useConfig, useMyBusinessProfile } from '@/api/queries';
import { useAuth } from '@/auth/AuthProvider';
import { Banner, Button, Field, FieldLabel, LoadingState, OptionGroup, Row, Screen, Text } from '@/components';
import { applyApiErrors, preparedResolver } from '@/features/forms';
import { MARKETING_GOAL_LABELS } from '@/lib/labels';
import { space } from '@/theme';

interface Values {
  marketingGoal: MarketingGoal | '';
  preferredCategories: string[];
  budgetMin: string;
  budgetMax: string;
  preferredPlatforms: Platform[];
  preferredEmirates: string[];
  targetMarket: TargetMarket | '';
}

const money = (s: string) => (s.trim() ? parseMajorToMinor(s) ?? -1 : null);
const prepare = (v: Values) => ({ ...v, marketingGoal: v.marketingGoal || undefined, targetMarket: v.targetMarket || null, budgetMin: money(v.budgetMin), budgetMax: money(v.budgetMax) });

export default function BusinessPreferences() {
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const { setUser } = useAuth();
  const config = useConfig();
  const existing = useMyBusinessProfile();
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, setError, reset, formState } = useForm<Values>({
    resolver: preparedResolver(businessPreferencesSchema, prepare),
    defaultValues: { marketingGoal: '', preferredCategories: [], budgetMin: '', budgetMax: '', preferredPlatforms: [], preferredEmirates: [], targetMarket: '' },
  });

  useEffect(() => {
    const p = existing.data?.preferences;
    if (!p) return;
    reset({
      marketingGoal: (p.marketingGoal as MarketingGoal | null) ?? '',
      preferredCategories: p.preferredCategories,
      budgetMin: p.budgetMin != null ? minorToMajorString(p.budgetMin) : '',
      budgetMax: p.budgetMax != null ? minorToMajorString(p.budgetMax) : '',
      preferredPlatforms: p.preferredPlatforms,
      preferredEmirates: p.preferredEmirates,
      targetMarket: p.targetMarket ?? '',
    });
  }, [existing.data, reset]);

  const submit = handleSubmit(async (parsed) => {
    setFormError(null);
    try {
      const me = await api.put<MeUser>('/v1/business/preferences', parsed);
      setUser(me);
      void qc.invalidateQueries({ queryKey: qk.myBusiness });
      void qc.invalidateQueries({ queryKey: qk.promotion });
      if (edit) router.back();
      else router.replace('/onboarding/business-complete');
    } catch (e) {
      setFormError(applyApiErrors(e, setError, ['marketingGoal', 'preferredCategories', 'budgetMin', 'budgetMax', 'preferredPlatforms', 'preferredEmirates']));
    }
  });

  if (existing.isLoading) {
    return (
      <Screen>
        <LoadingState variant="detail" />
      </Screen>
    );
  }

  return (
    <Screen footer={<Button label={edit ? 'Save changes' : 'Finish setup'} onPress={submit} loading={formState.isSubmitting} />}>
      <Stack.Screen options={{ title: edit ? 'Marketing preferences' : 'Your goals' }} />
      <View style={{ gap: space.xl }}>
        {!edit ? (
          <View style={{ gap: space.xs }}>
            <Text variant="caption" muted>
              Step 2 of 2
            </Text>
            <Text variant="title">What do you want from creators?</Text>
            <Text muted>We use this to sort creators for you. You can change it any time.</Text>
          </View>
        ) : null}
        {formError ? <Banner tone="danger" body={formError} /> : null}
        <Controller
          control={control}
          name="marketingGoal"
          render={({ field, fieldState }) => (
            <View style={{ gap: space.sm }}>
              <FieldLabel label="Main goal" error={fieldState.error ? 'Choose a goal' : undefined} />
              <OptionGroup options={MARKETING_GOALS.map((g) => ({ value: g, label: MARKETING_GOAL_LABELS[g] }))} value={field.value || null} onChange={(v) => field.onChange(v)} />
            </View>
          )}
        />
        <Controller
          control={control}
          name="targetMarket"
          render={({ field }) => (
            <View style={{ gap: space.sm }}>
              <FieldLabel label="Who do you want to reach?" optional />
              <OptionGroup options={TARGET_MARKETS.map((t) => ({ value: t, label: TARGET_MARKET_LABELS[t] }))} value={field.value || null} onChange={(v) => field.onChange(v)} />
            </View>
          )}
        />
        <Controller
          control={control}
          name="preferredPlatforms"
          render={({ field }) => (
            <View style={{ gap: space.sm }}>
              <FieldLabel label="Platforms" optional />
              <OptionGroup multiple options={PLATFORMS.map((p) => ({ value: p, label: PLATFORM_LABELS[p] }))} value={field.value} onChange={(v) => field.onChange(v)} />
            </View>
          )}
        />
        <View style={{ gap: space.sm }}>
          <FieldLabel label="Budget per collaboration (AED)" optional />
          <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <Controller
                control={control}
                name="budgetMin"
                render={({ field, fieldState }) => <Field label="From" keyboardType="decimal-pad" value={field.value} onChangeText={field.onChange} error={fieldState.error ? 'Enter an amount' : undefined} prefix="AED" />}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Controller
                control={control}
                name="budgetMax"
                render={({ field, fieldState }) => <Field label="To" keyboardType="decimal-pad" value={field.value} onChangeText={field.onChange} error={fieldState.error ? 'Enter an amount' : undefined} prefix="AED" />}
              />
            </View>
          </Row>
        </View>
        <Controller
          control={control}
          name="preferredCategories"
          render={({ field }) => (
            <View style={{ gap: space.sm }}>
              <FieldLabel label="Creator niches" optional />
              {config.data ? (
                <OptionGroup multiple options={config.data.categories.map((c) => ({ value: c.slug, label: c.name }))} value={field.value} onChange={(v) => field.onChange(v)} />
              ) : null}
            </View>
          )}
        />
        <Controller
          control={control}
          name="preferredEmirates"
          render={({ field }) => (
            <View style={{ gap: space.sm }}>
              <FieldLabel label="Where your customers are" optional />
              <OptionGroup multiple options={UAE_EMIRATES.map((e) => ({ value: e, label: e }))} value={field.value} onChange={(v) => field.onChange(v)} />
            </View>
          )}
        />
      </View>
    </Screen>
  );
}
