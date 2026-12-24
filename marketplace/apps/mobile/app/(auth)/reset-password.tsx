import { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { resetPasswordSchema } from '@cm/shared';
import { type z } from 'zod';
import { api } from '@/api';
import { Banner, Button, Field, Screen, Text, useToast } from '@/components';
import { CodeInput } from '@/features/CodeInput';
import { applyApiErrors } from '@/features/forms';
import { PasswordField } from '@/features/PasswordField';
import { space } from '@/theme';

type In = z.input<typeof resetPasswordSchema>;
type Out = z.output<typeof resetPasswordSchema>;

export default function ResetPassword() {
  const { email = '' } = useLocalSearchParams<{ email?: string }>();
  const router = useRouter();
  const toast = useToast();
  const [error, setErr] = useState<string | null>(null);
  const { control, handleSubmit, setError, formState } = useForm<In, unknown, Out>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { email, code: '', password: '', confirmPassword: '' },
  });
  const onSubmit = handleSubmit(async (v) => {
    setErr(null);
    try {
      await api.post('/v1/auth/password/reset', v, { anonymous: true });
      toast('Password updated. Log in with your new password.');
      router.replace('/sign-in');
    } catch (err) {
      setErr(applyApiErrors(err, setError, ['email', 'code', 'password', 'confirmPassword']));
    }
  });
  return (
    <Screen footer={<Button label="Set new password" onPress={onSubmit} loading={formState.isSubmitting} />}>
      <View style={{ gap: space.xs }}>
        <Text variant="display" accessibilityRole="header">
          Enter your code
        </Text>
        <Text muted>If an account exists for this email, we sent a 6-digit code. It expires in 10 minutes.</Text>
      </View>
      {error ? <Banner tone="danger" body={error} /> : null}
      <Controller
        control={control}
        name="email"
        render={({ field, fieldState }) => (
          <Field label="Email" value={field.value} onChangeText={field.onChange} error={fieldState.error?.message} keyboardType="email-address" autoCapitalize="none" />
        )}
      />
      <Controller control={control} name="code" render={({ field, fieldState }) => <CodeInput value={field.value} onChange={field.onChange} error={fieldState.error?.message} />} />
      <Controller
        control={control}
        name="password"
        render={({ field, fieldState }) => (
          <PasswordField label="New password" hint="At least 15 characters. A few words with a number between them works well." value={field.value} onChangeText={field.onChange} error={fieldState.error?.message} />
        )}
      />
      <Controller
        control={control}
        name="confirmPassword"
        render={({ field, fieldState }) => <PasswordField label="Confirm new password" value={field.value} onChangeText={field.onChange} error={fieldState.error?.message} />}
      />
    </Screen>
  );
}
