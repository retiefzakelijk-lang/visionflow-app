import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { View } from 'react-native';
import { supportTicketSchema, type SupportTicketDTO } from '@cm/shared';
import type { z } from 'zod';
import { api } from '@/api';
import { qk } from '@/api/queries';
import { Banner, Button, Field, FieldLabel, OptionGroup, Screen, Text, useToast } from '@/components';
import { applyApiErrors } from '@/features/forms';
import { TICKET_CATEGORIES, type TicketCategory } from '@/lib/help';
import { useState } from 'react';
import { space } from '@/theme';

type Values = z.input<typeof supportTicketSchema>;

export default function NewTicket() {
  const params = useLocalSearchParams<{ dealId?: string; reference?: string; category?: string }>();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const initialCategory = (TICKET_CATEGORIES.some((c) => c.value === params.category) ? params.category : params.dealId ? 'offers' : 'other') as TicketCategory;
  const { control, handleSubmit, setError, formState } = useForm<Values>({
    resolver: zodResolver(supportTicketSchema),
    defaultValues: {
      subject: params.reference ? `Question about ${params.reference}` : '',
      category: initialCategory,
      body: '',
      dealId: params.dealId ?? null,
    },
  });

  const submit = handleSubmit(async (v) => {
    setFormError(null);
    try {
      const t = await api.post<SupportTicketDTO>('/v1/support/tickets', v);
      void qc.invalidateQueries({ queryKey: qk.tickets });
      toast(`Ticket ${t.reference} created. We'll reply by email and here.`);
      router.replace(`/support/${t.id}`);
    } catch (e) {
      setFormError(applyApiErrors(e, setError, ['subject', 'category', 'body', 'dealId']));
    }
  });

  return (
    <Screen footer={<Button label="Send to support" onPress={submit} loading={formState.isSubmitting} />}>
      <Stack.Screen options={{ title: 'Contact support' }} />
      <View style={{ gap: space.lg }}>
        <Text muted>Tell us what happened. Don't include card numbers or passwords.</Text>
        {params.reference ? <Banner tone="info" body={`This ticket will be linked to deal ${params.reference}.`} /> : null}
        {formError ? <Banner tone="danger" body={formError} /> : null}
        <Controller
          control={control}
          name="category"
          render={({ field, fieldState }) => (
            <View style={{ gap: space.sm }}>
              <FieldLabel label="Topic" error={fieldState.error?.message} />
              <OptionGroup options={TICKET_CATEGORIES.map((c) => ({ value: c.value, label: c.label }))} value={field.value} onChange={field.onChange} />
            </View>
          )}
        />
        <Controller
          control={control}
          name="subject"
          render={({ field, fieldState }) => <Field label="Subject" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} maxLength={140} />}
        />
        <Controller
          control={control}
          name="body"
          render={({ field, fieldState }) => (
            <Field label="Details" multiline value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} hint="At least 10 characters" maxLength={4000} />
          )}
        />
      </View>
    </Screen>
  );
}
