import { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { registerSchema, type AuthSession, type RegisterInput } from '@cm/shared';
import { type z } from 'zod';
import { api } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { Banner, Button, Checkbox, Field, Row, Screen, Text } from '@/components';
import { applyApiErrors } from '@/features/forms';
import { LegalLinks } from '@/features/LegalLinks';
import { PasswordField } from '@/features/PasswordField';
import { colors, space } from '@/theme';

type FormIn = z.input<typeof registerSchema>;
type FormOut = z.output<typeof registerSchema>;
const FIELDS = ['fullName', 'email', 'password', 'confirmPassword', 'phoneCountryCode', 'phoneNumber', 'acceptTerms', 'acceptRules', 'marketingConsent'];

export default function Register() {
  const params = useLocalSearchParams<{ role?: string }>();
  const role: RegisterInput['role'] = params.role === 'creator' ? 'creator' : 'business';
  const router = useRouter();
  const { acceptSession } = useAuth();
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, setError, setValue, formState } = useForm<FormIn, unknown, FormOut>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      role,
      fullName: '',
      email: '',
      password: '',
      confirmPassword: '',
      phoneCountryCode: '+971',
      phoneNumber: '',
      acceptTerms: false as unknown as true,
      acceptRules: false as unknown as true,
      marketingConsent: false,
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const session = await api.post<AuthSession>(
        '/v1/auth/register',
        { ...values, role },
        { anonymous: true },
      );
      await acceptSession(session);
      router.replace('/verify');
    } catch (err) {
      setFormError(applyApiErrors(err, setError, FIELDS));
    }
  });

  return (
    <Screen footer={<Button label="Create account" onPress={onSubmit} loading={formState.isSubmitting} />}>
      <View style={{ gap: space.xs }}>
        <Text variant="caption" color={colors.coral500} style={{ textTransform: 'uppercase', letterSpacing: 0.8 }}>
          {role === 'creator' ? 'Creator account' : 'Business account'}
        </Text>
        <Text variant="display" accessibilityRole="header">
          {role === 'creator' ? 'Turn your content into paid collaborations.' : 'Create your business account'}
        </Text>
        <Text muted>
          {role === 'creator'
            ? 'You set your own rates and receive offers from UAE businesses.'
            : 'Find local creators and agree clear deliverables before anyone pays.'}
        </Text>
      </View>
      {formError ? <Banner tone="danger" body={formError} /> : null}
      <Controller
        control={control}
        name="fullName"
        render={({ field, fieldState }) => (
          <Field label="Full name" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} autoComplete="name" textContentType="name" />
        )}
      />
      <Controller
        control={control}
        name="email"
        render={({ field, fieldState }) => (
          <Field
            label={role === 'business' ? 'Work email' : 'Email'}
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            textContentType="emailAddress"
          />
        )}
      />
      <Controller
        control={control}
        name="password"
        render={({ field, fieldState }) => (
          <PasswordField
            label="Password"
            hint="At least 15 characters. A few words with a number between them works well."
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
            textContentType="newPassword"
            autoComplete="new-password"
          />
        )}
      />
      <Controller
        control={control}
        name="confirmPassword"
        render={({ field, fieldState }) => (
          <PasswordField label="Confirm password" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} textContentType="newPassword" />
        )}
      />
      <Row gap={space.sm} style={{ alignItems: 'flex-start' }}>
        <View style={{ width: 96 }}>
          <Controller
            control={control}
            name="phoneCountryCode"
            render={({ field, fieldState }) => (
              <Field label="Code" value={field.value ?? ''} onChangeText={field.onChange} error={fieldState.error?.message} keyboardType="phone-pad" />
            )}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Controller
            control={control}
            name="phoneNumber"
            render={({ field, fieldState }) => (
              <Field
                label="Mobile number"
                value={field.value ?? ''}
                onChangeText={(t) => field.onChange(t.replace(/\D/g, ''))}
                error={fieldState.error?.message}
                keyboardType="number-pad"
                textContentType="telephoneNumber"
                hint="We send a code by text message or WhatsApp to verify it."
              />
            )}
          />
        </View>
      </Row>
      {/* One tick covers the Terms, the Privacy Notice and the rules for this account type. */}
      <Controller
        control={control}
        name="acceptTerms"
        render={({ field, fieldState }) => (
          <Checkbox
            checked={!!field.value}
            onChange={(on) => {
              field.onChange(on);
              setValue('acceptRules', on as never, { shouldValidate: true });
            }}
            label={`I have read and accept the Terms of Service, the Privacy Policy and the ${role === 'creator' ? 'Creator' : 'Business'} Rules`}
            error={fieldState.error?.message ?? formState.errors.acceptRules?.message}
          />
        )}
      />
      <LegalLinks kinds={role === 'creator' ? ['terms', 'privacy', 'creator_rules'] : ['terms', 'privacy', 'business_rules']} />
      <Controller
        control={control}
        name="marketingConsent"
        render={({ field }) => (
          <Checkbox checked={!!field.value} onChange={field.onChange} label="Send me product news and offers" description="Optional. You can change this any time." />
        )}
      />
      <Text variant="small" muted align="center">
        Already have an account?{' '}
        <Text variant="smallStrong" color={colors.navy800} onPress={() => router.replace('/sign-in')} accessibilityRole="link">
          Log in
        </Text>
      </Text>
    </Screen>
  );
}
