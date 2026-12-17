import { useState } from 'react';
import { View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useMutation } from '@tanstack/react-query';
import { ImagePlus } from 'lucide-react-native';
import { PLATFORMS, PLATFORM_LABELS, checkPostUrl, type DealDetailDTO, type Platform } from '@cm/shared';
import { api, errorMessage } from '@/api';
import { useInvalidateDeal } from '@/api/queries';
import { Banner, Button, Field, FieldLabel, OptionGroup, Screen, Section, Text, useToast } from '@/components';
import { UploadList } from '@/features/content/UploadList';
import { useUploadQueue } from '@/features/content/useUploadQueue';
import { WithDeal } from '@/features/deals/DealScreen';
import { space } from '@/theme';

export default function PostLinkScreen() {
  return <WithDeal title="Submit live post">{(deal) => <PostLinkForm deal={deal} />}</WithDeal>;
}

function PostLinkForm({ deal }: { deal: DealDetailDTO }) {
  const router = useRouter();
  const toast = useToast();
  const invalidate = useInvalidateDeal();
  const evidence = useUploadQueue('post_evidence', { dealId: deal.id, max: 5 });
  const [url, setUrl] = useState('');
  const [platform, setPlatform] = useState<Platform>(deal.agreedTerms?.platform ?? 'instagram');
  const [urlError, setUrlError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const flagged = deal.postLinks.find((p) => p.status === 'flagged');

  const submit = useMutation({
    mutationFn: () => api.post<DealDetailDTO>(`/v1/deals/${deal.id}/post-links`, { url: url.trim(), platform, evidenceUploadIds: evidence.uploadIds }),
    onSuccess: (fresh) => {
      invalidate(deal.id, fresh);
      toast('Post link submitted. The business will confirm it.');
      router.back();
    },
    onError: (e) => setError(errorMessage(e)),
  });

  const onSubmit = () => {
    setError(null);
    // Same check the server runs; the server result is what counts.
    const check = checkPostUrl(url.trim(), platform);
    if (check.status === 'fail') {
      setUrlError(check.detail ?? 'Use the public https:// link to the post.');
      return;
    }
    setUrlError(undefined);
    submit.mutate();
  };

  return (
    <Screen footer={<Button label="Submit post link" onPress={onSubmit} loading={submit.isPending} disabled={evidence.busy || deal.status !== 'awaiting_live_post'} />}>
      <Stack.Screen options={{ title: 'Submit live post' }} />
      <Text muted>Publish the approved content on your channel, then share the public link. Add a screenshot so the business can check it quickly.</Text>
      {deal.status !== 'awaiting_live_post' ? <Banner tone="info" body="A post link can be submitted after the business approves your content." /> : null}
      {flagged?.comment ? <Banner tone="warning" title="The business flagged your last link" body={flagged.comment} /> : null}
      {error ? <Banner tone="danger" body={error} /> : null}
      <Field label="Post URL" value={url} onChangeText={setUrl} placeholder="https://www.instagram.com/p/…" autoCapitalize="none" keyboardType="url" error={urlError} />
      <View style={{ gap: space.xs }}>
        <FieldLabel label="Platform" />
        <OptionGroup options={PLATFORMS.map((p) => ({ value: p, label: PLATFORM_LABELS[p] }))} value={platform} onChange={(v) => setPlatform(v as Platform)} />
      </View>
      <Section title="Screenshot evidence" subtitle="Optional but recommended.">
        <UploadList items={evidence.items} onRetry={evidence.retry} onRemove={evidence.remove} error={evidence.pickError} />
        <Button label="Add screenshot" icon={ImagePlus} variant="secondary" size="sm" onPress={() => evidence.pick('images')} />
      </Section>
    </Screen>
  );
}
