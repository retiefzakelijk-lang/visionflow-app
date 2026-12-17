import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useMutation } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react-native';
import { PLATFORM_LABELS, type DealDetailDTO } from '@cm/shared';
import { api, errorMessage } from '@/api';
import { useInvalidateDeal } from '@/api/queries';
import { Banner, Button, Card, Field, Row, Screen, Section, Text, useToast } from '@/components';
import { MediaViewer, Thumb } from '@/features/content/MediaView';
import { WithDeal } from '@/features/deals/DealScreen';
import { openLink } from '@/features/LegalLinks';
import { formatDateTime } from '@/lib/format';
import { colors, screenPadding, space } from '@/theme';

export default function PostReviewScreen() {
  return <WithDeal title="Check live post">{(deal) => <PostReview deal={deal} />}</WithDeal>;
}

function PostReview({ deal }: { deal: DealDetailDTO }) {
  const router = useRouter();
  const toast = useToast();
  const invalidate = useInvalidateDeal();
  const { width } = useWindowDimensions();
  const link = deal.postLinks.find((p) => p.status === 'submitted') ?? null;
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [viewer, setViewer] = useState<{ uri: string | null; mimeType: string } | null>(null);

  const decide = useMutation({
    mutationFn: (decision: 'confirm' | 'flag') =>
      api.post<DealDetailDTO>(`/v1/deals/${deal.id}/post-links/review`, { postLinkId: link!.id, decision, comment: comment.trim() || null }),
    onSuccess: (fresh, decision) => {
      invalidate(deal.id, fresh);
      toast(decision === 'confirm' ? 'Post confirmed as live.' : 'Problem reported to the creator.');
      router.back();
    },
    onError: (e) => setError(errorMessage(e)),
  });

  if (!link) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Check live post' }} />
        <Banner tone="info" body="There is no post link waiting for confirmation." />
      </Screen>
    );
  }

  return (
    <Screen
      footer={
        <>
          <Button label="Confirm post is live" onPress={() => decide.mutate('confirm')} loading={decide.isPending && decide.variables === 'confirm'} disabled={decide.isPending} />
          <Button
            label="Report a problem"
            variant="secondary"
            onPress={() => {
              if (!comment.trim()) {
                setError('Explain what is wrong with the post before reporting a problem.');
                return;
              }
              decide.mutate('flag');
            }}
            loading={decide.isPending && decide.variables === 'flag'}
            disabled={decide.isPending}
          />
        </>
      }
    >
      <Stack.Screen options={{ title: 'Check live post' }} />
      <Text muted>Open the link and check the post matches the approved content and is public. Confirming moves the creator's payment toward release. Until it is paid out, you can still open a dispute from the deal.</Text>
      {error ? <Banner tone="danger" body={error} /> : null}
      <Card onPress={() => openLink(link.url)} accessibilityLabel="Open the post">
        <View style={{ gap: space.sm }}>
          <Text variant="bodyStrong">{PLATFORM_LABELS[link.platform]} post</Text>
          <Row gap={space.xs}>
            <ExternalLink size={16} color={colors.navy800} />
            <Text variant="small" color={colors.navy800} numberOfLines={2} style={{ flex: 1 }}>
              {link.url}
            </Text>
          </Row>
          <Text variant="caption" muted>
            Submitted {formatDateTime(link.createdAt)}
          </Text>
        </View>
      </Card>
      {link.evidence.length ? (
        <Section title="Screenshots from the creator">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {link.evidence.map((e, i) => (
              <Thumb
                key={e.id}
                uri={e.url}
                isVideo={false}
                size={Math.floor((Math.min(width, 520) - screenPadding * 2 - space.sm * 2) / 3)}
                label={`Screenshot ${i + 1}`}
                onPress={() => setViewer({ uri: e.url, mimeType: 'image/png' })}
              />
            ))}
          </View>
        </Section>
      ) : null}
      <Field label="Comment" optional value={comment} onChangeText={setComment} multiline hint="Required if you report a problem." />
      <MediaViewer item={viewer} onClose={() => setViewer(null)} />
    </Screen>
  );
}
