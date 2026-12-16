import { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { forgotPasswordSchema } from '@cm/shared';
import { type z } from 'zod';
import { api, errorMessage } from '@/api';
import { Banner, Button, Field, Screen, Text } from '@/components';
import { space } from '@/theme';

type Values = z.input<typeof forgotPasswordSchema>;

export default function ForgotPassword() {
  const router = useRouter();
  const [error, setErr] = useState<string | null>(null);
  const { control, handleSubmit, formState } = useForm<Values, unknown, z.output<typeof forgotPasswordSchema>>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });
  const onSubmit = handleSubmit(async ({ email }) => {
    setErr(null);
    try {
      await api.post('/v1/auth/password/forgot', { email }, { anonymous: true });
      router.replace({ pathname: '/reset-password', params: { email } });
    } catch (err) {
      setErr(errorMessage(err));
    }
  });
  return (
    <Screen footer={<Button label="Send reset code" onPress={onSubmit} loading={formState.isSubmitting} />}>
      <View style={{ gap: space.xs }}>
        <Text variant="display" accessibilityRole="header">
          Reset your password
        </Text>
        <Text muted>Enter your account email. If an account exists, we'll send a 6-digit code.</Text>
      </View>
      {error ? <Banner tone="danger" body={error} /> : null}
      <Controller
        control={control}
        name="email"
        render={({ field, fieldState }) => (
          <Field label="Email" value={field.value} onChangeText={field.onChange} error={fieldState.error?.message} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
        )}
      />
    </Screen>
  );
}
