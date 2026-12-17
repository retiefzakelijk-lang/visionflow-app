import { useState } from 'react';
import { View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation } from '@tanstack/react-query';
import { PLATFORM_LABELS, type DealDetailDTO } from '@cm/shared';
import { api, errorMessage } from '@/api';
import { useDeal, useInvalidateDeal } from '@/api/queries';
import { Banner, Button, Card, Checkbox, ErrorState, Field, LoadingState, Row, Screen, Section, StatusChip, Text, useConfirm, useToast } from '@/components';
import { AdvisoryNotes, CheckReport } from '@/features/content/CheckReport';
import { MediaPreview } from '@/features/content/MediaView';
import { formatDuration } from '@/lib/format';
import { space } from '@/theme';

/** Content review (spec §9.1–9.3). Checklist comes from the deal brief (server). */
export default function ReviewContent() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useDeal(id);
  if (q.isLoading)
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Review content' }} />
        <LoadingState variant="detail" rows={1} />
      </Screen>
    );
  if (q.isError || !q.data)
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Review content' }} />
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      </Screen>
    );
  return <ReviewForm deal={q.data} />;
}

function ReviewForm({ deal }: { deal: DealDetailDTO }) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const invalidate = useInvalidateDeal();
  const submission = deal.submissions.find((s) => s.status === 'in_review') ?? deal.submissions[0] ?? null;
  const items = [...deal.checklist, { key: 'other', label: 'Something else (explain below)' }];
  // Items the automatic checks passed start ticked; the reviewer can still untick them.
  const [checks, setChecks] = useState<Record<string, boolean>>(() => {
    const passed = new Set((submission?.automatedCheck?.items ?? []).filter((i) => i.status === 'pass').map((i) => i.key));
    return Object.fromEntries(deal.checklist.map((c) => [c.key, passed.has(c.key)]));
  });
  const [otherIssue, setOtherIssue] = useState(false);
  const [comment, setComment] = useState('');
  const [timestamp, setTimestamp] = useState('');
  const [errors, setErrors] = useState<{ comment?: string; items?: string; timestamp?: string; form?: string }>({});
  const revisionsLeft = deal.revisionsIncluded - deal.revisionsUsed;
  const reviewable = deal.status === 'business_review' && submission?.status === 'in_review';

  const mutation = useMutation({
    mutationFn: (decision: 'approve' | 'request_changes') => {
      const checklist = Object.fromEntries(deal.checklist.map((c) => [c.key, !!checks[c.key]]));
      if (decision === 'approve') {
        return api.post<DealDetailDTO>(`/v1/deals/${deal.id}/review`, { decision, submissionId: submission!.id, checklist, comment: comment.trim() || null });
      }
      const failedItems = [...deal.checklist.filter((c) => !checks[c.key]).map((c) => c.key), ...(otherIssue ? ['other'] : [])];
      return api.post<DealDetailDTO>(`/v1/deals/${deal.id}/review`, {
        decision,
        submissionId: submission!.id,
        checklist,
        failedItems,
        comment: comment.trim(),
        timestampSeconds: timestamp.trim() ? Number(timestamp) : null,
      });
    },
    onSuccess: (fresh, decision) => {
      invalidate(deal.id, fresh);
      toast(decision === 'approve' ? 'Content approved.' : 'Changes requested. The creator has been told.');
      router.back();
    },
    onError: (e) => setErrors({ form: errorMessage(e) }),
  });

  if (!submission) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Review content' }} />
        <Banner tone="info" title="No content yet" body="The creator hasn't submitted content for this deal." />
      </Screen>
    );
  }

  const failedCount = deal.checklist.filter((c) => !checks[c.key]).length + (otherIssue ? 1 : 0);

  const approve = async () => {
    setErrors({});
    const unchecked = deal.checklist.filter((c) => !checks[c.key]).length;
    if (unchecked) {
      const ok = await confirm({
        title: 'Approve with unticked items?',
        body: `${unchecked} checklist item${unchecked === 1 ? ' is' : 's are'} not ticked. Approval is final for this version.`,
        confirmLabel: 'Approve content',
      });
      if (!ok) return;
    }
    mutation.mutate('approve');
  };

  const requestChanges = () => {
    const next: typeof errors = {};
    if (failedCount === 0) next.items = 'Leave at least one item unticked, or choose "Something else".';
    if (comment.trim().length < 10) next.comment = 'Explain what needs to change (at least 10 characters).';
    if (timestamp.trim() && !/^\d+$/.test(timestamp.trim())) next.timestamp = 'Enter whole seconds, for example 12.';
    setErrors(next);
    if (Object.keys(next).length) return;
    mutation.mutate('request_changes');
  };

  return (
    <Screen
      footer={
        reviewable ? (
          <>
            <Button label="Approve content" onPress={approve} loading={mutation.isPending && mutation.variables === 'approve'} disabled={mutation.isPending} testID="approve-content" />
            <Button
              label={revisionsLeft > 0 ? `Request changes (${revisionsLeft} left)` : 'No revisions left'}
              variant="secondary"
              onPress={requestChanges}
              disabled={revisionsLeft <= 0 || mutation.isPending}
              loading={mutation.isPending && mutation.variables === 'request_changes'}
            />
          </>
        ) : undefined
      }
    >
      <Stack.Screen options={{ title: 'Review content' }} />
      <View style={{ gap: space.xs }}>
        <Text variant="title">{deal.counterpart.name}</Text>
        <Row gap={space.sm}>
          <Text variant="small" muted>
            {deal.deliverableSummary} · Version {submission.version}
          </Text>
          <StatusChip label={reviewable ? 'Waiting for your review' : 'Reviewed'} tone={reviewable ? 'warning' : 'neutral'} />
        </Row>
      </View>
      {!reviewable ? <Banner tone="info" body="This version is not waiting for review. You can still view it here." /> : null}
      {errors.form ? <Banner tone="danger" body={errors.form} /> : null}

      {submission.files.map((f) => (
        <MediaPreview key={f.id} uri={f.url} mimeType={f.mimeType} height={f.mimeType.startsWith('video/') ? 440 : 360} label={f.fileName} />
      ))}

      <Card>
        <View style={{ gap: space.xs }}>
          <Text variant="smallStrong">Caption</Text>
          <Text variant="body">{submission.caption || 'No caption provided.'}</Text>
          <Text variant="caption" muted>
            {PLATFORM_LABELS[submission.platform]}
            {submission.durationSeconds ? ` · ${formatDuration(submission.durationSeconds)}` : ''}
          </Text>
          {submission.note ? (
            <Text variant="small" muted>
              Note from creator: {submission.note}
            </Text>
          ) : null}
        </View>
      </Card>

      {submission.automatedCheck ? (
        <Section title="Automatic checks" subtitle="Run when the creator submitted. Items that passed are ticked below.">
          <Card>
            <CheckReport report={submission.automatedCheck} audience="business" />
          </Card>
        </Section>
      ) : null}
      <AdvisoryNotes advisory={submission.aiAdvisory} />

      {reviewable ? (
        <>
          <Section title="Brief checklist" subtitle="Tick each item the content meets. Unticked items are sent as changes needed.">
            <Card>
              <View style={{ gap: space.xs }}>
                {items.map((c) =>
                  c.key === 'other' ? (
                    <Checkbox key={c.key} checked={otherIssue} onChange={setOtherIssue} label={c.label} />
                  ) : (
                    <Checkbox key={c.key} checked={!!checks[c.key]} onChange={(v) => setChecks((s) => ({ ...s, [c.key]: v }))} label={c.label} />
                  ),
                )}
              </View>
            </Card>
            {errors.items ? (
              <Text variant="small" color="#C44747" accessibilityRole="alert">
                {errors.items}
              </Text>
            ) : null}
          </Section>
          <Text variant="small" muted>
            Revisions used: {deal.revisionsUsed} of {deal.revisionsIncluded}.{' '}
            {revisionsLeft <= 0 ? 'All agreed revisions are used. Message the creator, contact support, or open a dispute from the deal.' : ''}
          </Text>
          <Field label="Comment for the creator" value={comment} onChangeText={setComment} multiline error={errors.comment} hint="Required when requesting changes." />
          {submission.files.some((f) => f.mimeType.startsWith('video/')) ? (
            <Field label="Time in video" optional suffix="sec" value={timestamp} onChangeText={setTimestamp} keyboardType="number-pad" error={errors.timestamp} />
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}
