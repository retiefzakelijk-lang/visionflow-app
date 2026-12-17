import { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useAuth } from '@/auth/AuthProvider';
import { Banner, Button, Field, Screen, Text } from '@/components';
import { applyApiErrors } from '@/features/forms';
import { UaePassButton } from '@/features/legal/UaePassButton';
import { PasswordField } from '@/features/PasswordField';
import { homeRouteFor } from '@/lib/routing';
import { colors, space } from '@/theme';

const schema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
});
type Values = z.infer<typeof schema>;

export default function SignIn() {
  const router = useRouter();
  const { signIn, expired } = useAuth();
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, setError, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = handleSubmit(async ({ email, password }) => {
    setFormError(null);
    try {
      const user = await signIn(email, password);
      router.replace(homeRouteFor(user) as never);
    } catch (err) {
      setFormError(applyApiErrors(err, setError, ['email', 'password']));
    }
  });

  return (
    <Screen
      footer={
        <View style={{ gap: space.sm }}>
          <Button label="Log in" onPress={onSubmit} loading={formState.isSubmitting} testID="sign-in-submit" />
          <UaePassButton onError={setFormError} />
        </View>
      }
    >
      <View style={{ gap: space.xs }}>
        <Text variant="display" accessibilityRole="header">
          Welcome back
        </Text>
        <Text muted>Log in to manage your offers and collaborations.</Text>
      </View>
      {expired ? <Banner tone="warning" title="Your session ended" body="For your security, please log in again." /> : null}
      {formError ? <Banner tone="danger" body={formError} /> : null}
      <Controller
        control={control}
        name="email"
        render={({ field, fieldState }) => (
          <Field
            label="Email"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            textContentType="username"
            testID="sign-in-email"
          />
        )}
      />
      <Controller
        control={control}
        name="password"
        render={({ field, fieldState }) => (
          <PasswordField
            label="Password"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
            textContentType="password"
            autoComplete="current-password"
            onSubmitEditing={onSubmit}
            testID="sign-in-password"
          />
        )}
      />
      <Text
        variant="smallStrong"
        color={colors.navy800}
        accessibilityRole="link"
        onPress={() => router.push('/forgot-password')}
        style={{ paddingVertical: space.sm }}
      >
        Forgot password?
      </Text>
      <Text variant="small" muted align="center">
        New here?{' '}
        <Text variant="smallStrong" color={colors.navy800} accessibilityRole="link" onPress={() => router.push('/choose-role')}>
          Create an account
        </Text>
      </Text>
    </Screen>
  );
}
