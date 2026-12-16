import { useState } from 'react';
import { View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation } from '@tanstack/react-query';
import { ImagePlus, Video } from 'lucide-react-native';
import { PLATFORMS, PLATFORM_LABELS, type DealDetailDTO, type Platform } from '@cm/shared';
import { api, errorMessage } from '@/api';
import { useDeal, useInvalidateDeal } from '@/api/queries';
import { Banner, Button, Card, ErrorState, Field, FieldLabel, LoadingState, OptionGroup, Row, Screen, Section, Text, useToast } from '@/components';
import { UploadList } from '@/features/content/UploadList';
import { useUploadQueue } from '@/features/content/useUploadQueue';
import { humanize } from '@/lib/format';
import { space } from '@/theme';

/** Upload content (spec §8.6). Each submission is a new immutable version. */
export default function UploadContent() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useDeal(id);
  if (q.isLoading)
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Upload content' }} />
        <LoadingState variant="detail" rows={1} />
      </Screen>
    );
  if (q.isError || !q.data)
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Upload content' }} />
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      </Screen>
    );
  return <UploadForm deal={q.data} />;
}

function UploadForm({ deal }: { deal: DealDetailDTO }) {
  const router = useRouter();
  const toast = useToast();
  const invalidate = useInvalidateDeal();
  const queue = useUploadQueue('content', { dealId: deal.id, max: 10 });
  const terms = deal.agreedTerms;
  const [platform, setPlatform] = useState<Platform>(terms?.platform ?? 'instagram');
  const [caption, setCaption] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const lastReview = deal.submissions[0]?.reviews.find((r) => r.decision === 'request_changes');
  const nextVersion = (deal.submissions[0]?.version ?? 0) + 1;
  const videoDuration = Math.max(0, ...queue.items.filter((i) => i.status === 'done').map((i) => i.file.durationSeconds ?? 0)) || null;
  const tooLong = !!(terms?.maxDurationSeconds && videoDuration && videoDuration > terms.maxDurationSeconds);
  const allowed = deal.status === 'in_progress' || deal.status === 'changes_requested' || deal.status === 'payment_funded';

  const submit = useMutation({
    mutationFn: () =>
      api.post<DealDetailDTO>(`/v1/deals/${deal.id}/submissions`, {
        uploadIds: queue.uploadIds,
        caption: caption.trim() || null,
        platform,
        note: note.trim() || null,
        durationSeconds: videoDuration,
      }),
    onSuccess: (fresh) => {
      invalidate(deal.id, fresh);
      toast(`Version ${nextVersion} submitted for review.`);
      router.back();
    },
    onError: (e) => setError(errorMessage(e)),
  });

  return (
    <Screen
      footer={
        <Button
          label={`Submit version ${nextVersion}`}
          onPress={() => {
            setError(null);
            submit.mutate();
          }}
          loading={submit.isPending}
          disabled={!allowed || !queue.uploadIds.length || queue.busy}
          accessibilityHint={!queue.uploadIds.length ? 'Add at least one file first' : undefined}
        />
      }
    >
      <Stack.Screen options={{ title: deal.status === 'changes_requested' ? 'Submit revision' : 'Upload content' }} />
      {!allowed ? <Banner tone="warning" body="Content can be submitted once payment is confirmed and while the deal is in progress." /> : null}
      {lastReview && deal.status === 'changes_requested' ? (
        <Banner tone="warning" title="Changes requested">
          {lastReview.failedItems.length ? <Text variant="small">Fix: {lastReview.failedItems.map(humanize).join(', ')}</Text> : null}
          {lastReview.comment ? <Text variant="small">“{lastReview.comment}”</Text> : null}
          {lastReview.timestampSeconds != null ? <Text variant="caption">At {lastReview.timestampSeconds}s</Text> : null}
        </Banner>
      ) : null}
      {error ? <Banner tone="danger" body={error} /> : null}

      <Section title="Files" subtitle="Video or images. Your previous versions are kept unchanged.">
        <UploadList items={queue.items} onRetry={queue.retry} onRemove={queue.remove} error={queue.pickError} />
        <Row gap={space.sm}>
          <Button label="Add video" icon={Video} variant="secondary" size="sm" style={{ flex: 1 }} onPress={() => queue.pick('videos')} />
          <Button label="Add images" icon={ImagePlus} variant="secondary" size="sm" style={{ flex: 1 }} onPress={() => queue.pick('images')} />
        </Row>
        {tooLong ? (
          <Banner tone="warning" body={`This video is ${videoDuration}s. The agreed maximum is ${terms?.maxDurationSeconds}s, so it will be rejected.`} />
        ) : null}
      </Section>

      <Section title="Details">
        <Field label="Caption" value={caption} onChangeText={setCaption} multiline maxLength={2200} hint="Include the required tags, hashtags and disclosure." />
        <View style={{ gap: space.xs }}>
          <FieldLabel label="Platform" />
          <OptionGroup options={PLATFORMS.map((p) => ({ value: p, label: PLATFORM_LABELS[p] }))} value={platform} onChange={(v) => setPlatform(v as Platform)} />
        </View>
        <Field label="Note to the business" optional value={note} onChangeText={setNote} multiline maxLength={1000} />
      </Section>

      {deal.checklist.length ? (
        <Card tone="muted">
          <View style={{ gap: space.xs }}>
            <Text variant="smallStrong">The business will check</Text>
            {deal.checklist.map((c) => (
              <Text key={c.key} variant="small">
                • {c.label}
              </Text>
            ))}
          </View>
        </Card>
      ) : null}
    </Screen>
  );
}
