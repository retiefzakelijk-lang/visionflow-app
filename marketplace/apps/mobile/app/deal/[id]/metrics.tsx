import { useState } from 'react';
import { View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useMutation } from '@tanstack/react-query';
import { ImagePlus } from 'lucide-react-native';
import type { DealDetailDTO } from '@cm/shared';
import { api, errorMessage } from '@/api';
import { useInvalidateDeal } from '@/api/queries';
import { Banner, Button, Field, Row, Screen, Section, Text, useToast } from '@/components';
import { UploadList } from '@/features/content/UploadList';
import { useUploadQueue } from '@/features/content/useUploadQueue';
import { WithDeal } from '@/features/deals/DealScreen';
import { space } from '@/theme';

const FIELDS = [
  ['views', 'Views'],
  ['likes', 'Likes'],
  ['comments', 'Comments'],
  ['saves', 'Saves'],
  ['shares', 'Shares'],
  ['promoCodeUses', 'Offer code uses'],
  ['linkClicks', 'Link clicks'],
] as const;
type Key = (typeof FIELDS)[number][0];

export default function MetricsScreen() {
  return <WithDeal title="Add post stats">{(deal) => <MetricsForm deal={deal} />}</WithDeal>;
}

function MetricsForm({ deal }: { deal: DealDetailDTO }) {
  const router = useRouter();
  const toast = useToast();
  const invalidate = useInvalidateDeal();
  const evidence = useUploadQueue('metrics_evidence', { dealId: deal.id, max: 5 });
  const [values, setValues] = useState<Record<Key, string>>({ views: '', likes: '', comments: '', saves: '', shares: '', promoCodeUses: '', linkClicks: '' });
  const [errors, setErrors] = useState<Partial<Record<Key | 'form' | 'evidence', string>>>({});

  const submit = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = { evidenceUploadIds: evidence.uploadIds };
      for (const [k] of FIELDS) body[k] = values[k].trim() ? Number(values[k].replace(/[,\s]/g, '')) : null;
      return api.post<DealDetailDTO>(`/v1/deals/${deal.id}/metrics`, body);
    },
    onSuccess: (fresh) => {
      invalidate(deal.id, fresh);
      toast('Stats added. They are labelled as creator-submitted.');
      router.back();
    },
    onError: (e) => setErrors({ form: errorMessage(e) }),
  });

  const onSubmit = () => {
    const next: typeof errors = {};
    for (const [k] of FIELDS) {
      const v = values[k].replace(/[,\s]/g, '');
      if (v && !/^\d+$/.test(v)) next[k] = 'Whole number';
    }
    if (FIELDS.every(([k]) => !values[k].trim())) next.form = 'Enter at least one figure.';
    if (!evidence.uploadIds.length) next.evidence = 'Add a screenshot of the post insights as evidence.';
    setErrors(next);
    if (!Object.keys(next).length) submit.mutate();
  };

  return (
    <Screen footer={<Button label="Save stats" onPress={onSubmit} loading={submit.isPending} disabled={evidence.busy} />}>
      <Stack.Screen options={{ title: 'Add post stats' }} />
      <Text muted>Copy the figures from your post insights. They will be shown as “Creator provided” unless our team verifies them.</Text>
      {errors.form ? <Banner tone="danger" body={errors.form} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md }}>
        {FIELDS.map(([k, label]) => (
          <View key={k} style={{ width: '47%' }}>
            <Field label={label} optional value={values[k]} onChangeText={(t) => setValues((s) => ({ ...s, [k]: t }))} keyboardType="number-pad" error={errors[k]} />
          </View>
        ))}
      </View>
      <Section title="Screenshot evidence" subtitle="Required.">
        <UploadList items={evidence.items} onRetry={evidence.retry} onRemove={evidence.remove} error={evidence.pickError} />
        {errors.evidence ? <Banner tone="danger" body={errors.evidence} /> : null}
        <Row>
          <Button label="Add screenshot" icon={ImagePlus} variant="secondary" size="sm" onPress={() => evidence.pick('images')} />
        </Row>
      </Section>
    </Screen>
  );
}
