import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { useQueryClient } from '@tanstack/react-query';
import {
  DELIVERABLE_LABELS,
  DELIVERABLE_TYPES,
  PLATFORMS,
  PLATFORM_LABELS,
  minorToMajorString,
  packageSchema,
  parseMajorToMinor,
  type DeliverableType,
  type DeliveryMode,
  type MyCreatorProfileDTO,
  type Platform,
} from '@cm/shared';
import { api } from '@/api';
import { qk, useMyCreatorProfile } from '@/api/queries';
import { Banner, Button, Field, FieldLabel, LoadingState, OptionGroup, Row, Screen } from '@/components';
import { applyApiErrors, preparedResolver } from '@/features/forms';
import { space } from '@/theme';

interface Values {
  title: string;
  platform: Platform;
  deliverableType: DeliverableType;
  quantity: string;
  maxDurationSeconds: string;
  deliveryMode: DeliveryMode;
  price: string;
  deliveryDays: string;
  revisionsIncluded: string;
  usageRights: string;
  usageRightsDays: string;
  description: string;
}

const n = (s: string) => (s.trim() === '' ? null : /^\d+$/.test(s.trim()) ? Number(s.trim()) : -1);
const prepare = (v: Values) => ({
  title: v.title,
  platform: v.platform,
  deliverableType: v.deliverableType,
  quantity: n(v.quantity) ?? undefined,
  maxDurationSeconds: n(v.maxDurationSeconds),
  deliveryMode: v.deliveryMode,
  price: v.price.trim() ? (parseMajorToMinor(v.price) ?? -1) : undefined,
  deliveryDays: n(v.deliveryDays) ?? undefined,
  revisionsIncluded: n(v.revisionsIncluded) ?? undefined,
  usageRights: v.usageRights,
  usageRightsDays: n(v.usageRightsDays),
  description: v.description.trim() || null,
  addons: [],
});

const DEFAULTS: Values = {
  title: '',
  platform: 'instagram',
  deliverableType: 'reel',
  quantity: '1',
  maxDurationSeconds: '60',
  deliveryMode: 'posted',
  price: '',
  deliveryDays: '5',
  revisionsIncluded: '1',
  usageRights: 'Business may repost on its own organic social channels.',
  usageRightsDays: '30',
  description: '',
};

export default function CreatorPackageForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const q = useMyCreatorProfile();
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, setError, reset, formState } = useForm<Values>({ resolver: preparedResolver(packageSchema, prepare), defaultValues: DEFAULTS });
  const existing = id ? q.data?.packages.find((p) => p.id === id) : undefined;

  useEffect(() => {
    if (!existing) return;
    reset({
      title: existing.title,
      platform: existing.platform,
      deliverableType: existing.deliverableType,
      quantity: String(existing.quantity),
      maxDurationSeconds: existing.maxDurationSeconds != null ? String(existing.maxDurationSeconds) : '',
      deliveryMode: existing.deliveryMode,
      price: minorToMajorString(existing.price),
      deliveryDays: String(existing.deliveryDays),
      revisionsIncluded: String(existing.revisionsIncluded),
      usageRights: existing.usageRights,
      usageRightsDays: existing.usageRightsDays != null ? String(existing.usageRightsDays) : '',
      description: existing.description ?? '',
    });
  }, [existing, reset]);

  const submit = handleSubmit(async (parsed) => {
    setFormError(null);
    try {
      const profile = id
        ? await api.put<MyCreatorProfileDTO>(`/v1/creator/packages/${id}`, { ...(parsed as object), addons: existing?.addons.map((a) => ({ title: a.title, price: a.price })) ?? [] })
        : await api.post<MyCreatorProfileDTO>('/v1/creator/packages', parsed);
      qc.setQueryData(qk.myCreator, profile);
      router.back();
    } catch (e) {
      setFormError(applyApiErrors(e, setError, Object.keys(DEFAULTS)));
    }
  });

  if (id && q.isLoading) {
    return (
      <Screen>
        <LoadingState variant="detail" />
      </Screen>
    );
  }

  const text = (name: keyof Values, label: string, extra: Partial<React.ComponentProps<typeof Field>> = {}, msg?: string) => (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => <Field label={label} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error ? (msg ?? fieldState.error.message) : undefined} {...extra} />}
    />
  );

  return (
    <Screen footer={<Button label={id ? 'Save package' : 'Create package'} onPress={submit} loading={formState.isSubmitting} />}>
      <Stack.Screen options={{ title: id ? 'Edit package' : 'New package' }} />
      <View style={{ gap: space.lg }}>
        {formError ? <Banner tone="danger" body={formError} /> : null}
        {text('title', 'Package name', { placeholder: 'For example, Café visit Reel', maxLength: 80 }, 'Enter at least 3 characters')}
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
          name="deliverableType"
          render={({ field }) => (
            <View style={{ gap: space.sm }}>
              <FieldLabel label="Deliverable" />
              <OptionGroup options={DELIVERABLE_TYPES.map((d) => ({ value: d, label: DELIVERABLE_LABELS[d] }))} value={field.value} onChange={(v) => field.onChange(v)} />
            </View>
          )}
        />
        <Controller
          control={control}
          name="deliveryMode"
          render={({ field }) => (
            <View style={{ gap: space.sm }}>
              <FieldLabel label="Delivery" />
              <OptionGroup
                options={[
                  { value: 'posted', label: 'Posted on my account' },
                  { value: 'ugc_only', label: 'Content file only (UGC)' },
                ]}
                value={field.value}
                onChange={(v) => field.onChange(v)}
              />
            </View>
          )}
        />
        {text('price', 'Price', { prefix: 'AED', keyboardType: 'decimal-pad', hint: 'What the business pays for the deliverables. Your payout after the platform fee is shown on each offer.' }, 'Enter a price, for example 1500')}
        <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>{text('quantity', 'Quantity', { keyboardType: 'number-pad' }, '1 to 20')}</View>
          <View style={{ flex: 1 }}>{text('maxDurationSeconds', 'Max length', { keyboardType: 'number-pad', suffix: 'sec', optional: true }, '5 to 3600 seconds')}</View>
        </Row>
        <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>{text('deliveryDays', 'Delivery time', { keyboardType: 'number-pad', suffix: 'days' }, '1 to 90 days')}</View>
          <View style={{ flex: 1 }}>{text('revisionsIncluded', 'Revisions', { keyboardType: 'number-pad' }, '0 to 5')}</View>
        </Row>
        {text('usageRights', 'Usage rights', { multiline: true, maxLength: 300 }, 'Describe how the business may use the content')}
        {text('usageRightsDays', 'Usage period', { keyboardType: 'number-pad', suffix: 'days', optional: true, hint: 'Leave empty for no time limit' }, 'Up to 3650 days')}
        {text('description', 'Description', { multiline: true, optional: true, maxLength: 600 })}
      </View>
    </Screen>
  );
}
