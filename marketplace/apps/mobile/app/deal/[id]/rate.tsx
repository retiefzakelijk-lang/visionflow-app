import { useState } from 'react';
import { View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useMutation } from '@tanstack/react-query';
import type { DealDetailDTO } from '@cm/shared';
import { api, errorMessage } from '@/api';
import { useInvalidateDeal } from '@/api/queries';
import { Banner, Button, Field, Screen, Stars, Text, useToast } from '@/components';
import { WithDeal } from '@/features/deals/DealScreen';
import { space } from '@/theme';

export default function RateScreen() {
  return <WithDeal title="Rate collaboration">{(deal) => <RateForm deal={deal} />}</WithDeal>;
}

function RateForm({ deal }: { deal: DealDetailDTO }) {
  const router = useRouter();
  const toast = useToast();
  const invalidate = useInvalidateDeal();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const submit = useMutation({
    mutationFn: () => api.post<DealDetailDTO>(`/v1/deals/${deal.id}/rating`, { stars, comment: comment.trim() || null }),
    onSuccess: (fresh) => {
      invalidate(deal.id, fresh);
      toast('Thanks for your rating.');
      router.back();
    },
  });
  return (
    <Screen footer={<Button label="Submit rating" onPress={() => submit.mutate()} disabled={!stars} loading={submit.isPending} />}>
      <Stack.Screen options={{ title: 'Rate collaboration' }} />
      <Text variant="title">How was working with {deal.counterpart.name}?</Text>
      <Text muted>Ratings are shown on profiles only for completed deals.</Text>
      {submit.isError ? <Banner tone="danger" body={errorMessage(submit.error)} /> : null}
      {deal.myRating ? <Banner tone="info" body="You already rated this deal." /> : null}
      <View style={{ alignItems: 'center', gap: space.sm }}>
        <Stars value={stars} onChange={setStars} size={32} />
      </View>
      <Field label="Comment" optional value={comment} onChangeText={setComment} multiline maxLength={1000} />
    </Screen>
  );
}
