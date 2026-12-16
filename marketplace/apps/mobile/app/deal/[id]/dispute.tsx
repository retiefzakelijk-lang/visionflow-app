import { useState } from 'react';
import { View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useMutation } from '@tanstack/react-query';
import { ImagePlus } from 'lucide-react-native';
import { DISPUTE_REASONS, type DealDetailDTO, type DisputeReason } from '@cm/shared';
import { api, errorMessage } from '@/api';
import { useInvalidateDeal } from '@/api/queries';
import { Banner, Button, Field, FieldLabel, OptionGroup, Screen, Section, Text, useConfirm, useToast } from '@/components';
import { UploadList } from '@/features/content/UploadList';
import { useUploadQueue } from '@/features/content/useUploadQueue';
import { WithDeal } from '@/features/deals/DealScreen';
import { humanize } from '@/lib/format';
import { space } from '@/theme';

export default function DisputeScreen() {
  return <WithDeal title="Open a dispute">{(deal) => <DisputeForm deal={deal} />}</WithDeal>;
}

function DisputeForm({ deal }: { deal: DealDetailDTO }) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const invalidate = useInvalidateDeal();
  const evidence = useUploadQueue('dispute_evidence', { dealId: deal.id, max: 10 });
  const [reason, setReason] = useState<DisputeReason | null>(null);
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState<{ reason?: string; description?: string; form?: string }>({});

  const submit = useMutation({
    mutationFn: () => api.post<DealDetailDTO>(`/v1/deals/${deal.id}/disputes`, { reason, description: description.trim(), evidenceUploadIds: evidence.uploadIds }),
    onSuccess: (fresh) => {
      invalidate(deal.id, fresh);
      toast('Dispute opened. Our team will contact you.');
      router.back();
    },
    onError: (e) => setErrors({ form: errorMessage(e) }),
  });

  const onSubmit = async () => {
    const next: typeof errors = {};
    if (!reason) next.reason = 'Choose a reason';
    if (description.trim().length < 20) next.description = 'Describe the problem in a few sentences (at least 20 characters).';
    setErrors(next);
    if (Object.keys(next).length) return;
    const ok = await confirm({
      title: 'Open a dispute?',
      body: 'Automated payments on this deal are paused while our team reviews it. Both sides will be contacted.',
      confirmLabel: 'Open dispute',
      destructive: true,
    });
    if (ok) submit.mutate();
  };

  return (
    <Screen footer={<Button label="Open dispute" variant="destructive" onPress={onSubmit} loading={submit.isPending} disabled={evidence.busy} />}>
      <Stack.Screen options={{ title: 'Open a dispute' }} />
      <Text muted>If you can't resolve a problem by message, our team can review the deal. Refunds are never automatic and depend on the review.</Text>
      {errors.form ? <Banner tone="danger" body={errors.form} /> : null}
      <View style={{ gap: space.xs }}>
        <FieldLabel label="Reason" error={errors.reason} />
        <OptionGroup options={DISPUTE_REASONS.map((r) => ({ value: r, label: humanize(r) }))} value={reason} onChange={(v) => setReason(v as DisputeReason)} />
      </View>
      <Field label="What happened?" value={description} onChangeText={setDescription} multiline maxLength={2000} error={errors.description} />
      <Section title="Evidence" subtitle="Optional screenshots or files.">
        <UploadList items={evidence.items} onRetry={evidence.retry} onRemove={evidence.remove} error={evidence.pickError} />
        <Button label="Add evidence" icon={ImagePlus} variant="secondary" size="sm" onPress={() => evidence.pick('images')} />
      </Section>
    </Screen>
  );
}
