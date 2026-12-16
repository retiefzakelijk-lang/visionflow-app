import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { useQueryClient } from '@tanstack/react-query';
import { UAE_EMIRATES, businessProfileSchema, type MeUser } from '@cm/shared';
import { api } from '@/api';
import { qk, useConfig, useMyBusinessProfile } from '@/api/queries';
import { useAuth } from '@/auth/AuthProvider';
import { Banner, Button, Field, FieldLabel, LoadingState, OptionGroup, Screen, Text } from '@/components';
import { applyApiErrors, emptyToNull, preparedResolver } from '@/features/forms';
import { ImageUploadField } from '@/features/ImageUploadField';
import { initialsOf } from '@/features/TabHeader';
import { BUSINESS_TYPES, type BusinessType } from '@/lib/labels';
import { space } from '@/theme';

interface Values {
  businessName: string;
  businessType: BusinessType | '';
  categorySlug: string;
  description: string;
  websiteUrl: string;
  instagramHandle: string;
  tiktokHandle: string;
  emirate: string;
  city: string;
  area: string;
  businessEmail: string;
  businessPhone: string;
  logoUploadId: string;
  tradeLicenceNumber: string;
}
const FIELDS = ['businessName', 'businessType', 'categorySlug', 'description', 'websiteUrl', 'instagramHandle', 'tiktokHandle', 'emirate', 'city', 'area', 'businessEmail', 'businessPhone', 'tradeLicenceNumber'] as const;

const prepare = (v: Values) => ({ ...emptyToNull(v as unknown as Record<string, unknown>), countryCode: 'AE', instagramHandle: v.instagramHandle.replace(/^@/, '') || null, tiktokHandle: v.tiktokHandle.replace(/^@/, '') || null });

export default function BusinessDetails() {
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const { user, setUser } = useAuth();
  const config = useConfig();
  const existing = useMyBusinessProfile(!!user?.business);
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, setError, reset, watch, setValue, formState } = useForm<Values>({
    resolver: preparedResolver(businessProfileSchema, prepare),
    defaultValues: {
      businessName: '', businessType: '', categorySlug: '', description: '', websiteUrl: '', instagramHandle: '', tiktokHandle: '',
      emirate: 'Dubai', city: 'Dubai', area: '', businessEmail: '', businessPhone: '', logoUploadId: '', tradeLicenceNumber: '',
    },
  });

  useEffect(() => {
    const b = existing.data;
    if (!b) return;
    reset({
      businessName: b.businessName, businessType: b.businessType as BusinessType, categorySlug: b.category?.slug ?? '', description: b.description ?? '',
      websiteUrl: b.websiteUrl ?? '', instagramHandle: b.instagramHandle ?? '', tiktokHandle: b.tiktokHandle ?? '', emirate: b.emirate, city: b.city,
      area: b.area ?? '', businessEmail: b.businessEmail ?? '', businessPhone: b.businessPhone ?? '', logoUploadId: '', tradeLicenceNumber: '',
    });
  }, [existing.data, reset]);

  const submit = handleSubmit(async (parsed) => {
    setFormError(null);
    try {
      const me = await api.put<MeUser>('/v1/business/profile', parsed);
      setUser(me);
      void qc.invalidateQueries({ queryKey: qk.myBusiness });
      if (edit) router.back();
      else router.replace('/onboarding/business-preferences');
    } catch (e) {
      setFormError(applyApiErrors(e, setError, FIELDS));
    }
  });

  if (user?.business && existing.isLoading) {
    return (
      <Screen>
        <LoadingState variant="detail" />
      </Screen>
    );
  }

  const text = (name: (typeof FIELDS)[number], label: string, extra: Partial<React.ComponentProps<typeof Field>> = {}) => (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => <Field label={label} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} {...extra} />}
    />
  );

  return (
    <Screen footer={<Button label={edit ? 'Save changes' : 'Continue'} onPress={submit} loading={formState.isSubmitting} testID="business-details-submit" />}>
      <Stack.Screen options={{ title: edit ? 'Business profile' : 'Your business', headerBackVisible: !!edit }} />
      <View style={{ gap: space.lg }}>
        {!edit ? (
          <View style={{ gap: space.xs }}>
            <Text variant="caption" muted>
              Step 1 of 2
            </Text>
            <Text variant="title">Tell creators who you are</Text>
            <Text muted>Creators see this when they receive your offer.</Text>
          </View>
        ) : null}
        {formError ? <Banner tone="danger" body={formError} /> : null}
        <ImageUploadField
          label="Logo"
          purpose="logo"
          shape="square"
          currentUrl={existing.data?.logoUrl}
          initials={initialsOf(watch('businessName'))}
          onUploaded={(id) => setValue('logoUploadId', id ?? '')}
        />
        {text('businessName', 'Business name', { autoCapitalize: 'words', maxLength: 120 })}
        <Controller
          control={control}
          name="businessType"
          render={({ field, fieldState }) => (
            <View style={{ gap: space.sm }}>
              <FieldLabel label="Type of business" error={fieldState.error ? 'Choose a type' : undefined} />
              <OptionGroup options={BUSINESS_TYPES} value={field.value || null} onChange={(v) => field.onChange(v)} />
            </View>
          )}
        />
        <Controller
          control={control}
          name="categorySlug"
          render={({ field, fieldState }) => (
            <View style={{ gap: space.sm }}>
              <FieldLabel label="Category" error={fieldState.error ? 'Choose a category' : undefined} />
              {config.data ? (
                <OptionGroup options={config.data.categories.map((c) => ({ value: c.slug, label: c.name }))} value={field.value || null} onChange={(v) => field.onChange(v)} />
              ) : (
                <LoadingState rows={1} />
              )}
            </View>
          )}
        />
        <Controller
          control={control}
          name="emirate"
          render={({ field, fieldState }) => (
            <View style={{ gap: space.sm }}>
              <FieldLabel label="Emirate" error={fieldState.error?.message} />
              <OptionGroup options={UAE_EMIRATES.map((e) => ({ value: e, label: e }))} value={field.value} onChange={(v) => field.onChange(v)} />
            </View>
          )}
        />
        {text('city', 'City', { autoCapitalize: 'words' })}
        {text('area', 'Area or neighbourhood', { optional: true, hint: 'For example, Jumeirah or Al Seef' })}
        {text('description', 'About your business', { optional: true, multiline: true, maxLength: 600 })}
        {text('instagramHandle', 'Instagram handle', { optional: true, autoCapitalize: 'none', prefix: '@' })}
        {text('tiktokHandle', 'TikTok handle', { optional: true, autoCapitalize: 'none', prefix: '@' })}
        {text('websiteUrl', 'Website', { optional: true, autoCapitalize: 'none', keyboardType: 'url', placeholder: 'https://' })}
        {text('businessEmail', 'Business email', { optional: true, autoCapitalize: 'none', keyboardType: 'email-address' })}
        {text('businessPhone', 'Business phone', { optional: true, keyboardType: 'phone-pad' })}
        {text('tradeLicenceNumber', 'Trade licence number', { optional: true, hint: edit ? 'Kept private. Leave blank to keep the number already on file.' : 'Helps us verify your business faster' })}
      </View>
    </Screen>
  );
}
