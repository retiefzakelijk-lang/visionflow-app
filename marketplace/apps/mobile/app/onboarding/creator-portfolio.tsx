import { useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { Stack } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Images, Trash2 } from 'lucide-react-native';
import { PLATFORMS, PLATFORM_LABELS, type MyCreatorProfileDTO, type Platform, type PortfolioItemDTO } from '@cm/shared';
import { api, errorMessage } from '@/api';
import { qk, useMyCreatorProfile } from '@/api/queries';
import { Banner, Button, Card, Checkbox, EmptyState, ErrorState, Field, FieldLabel, IconButton, LoadingState, OptionGroup, Screen, Text, useConfirm, useToast } from '@/components';
import { MediaViewer, Thumb } from '@/features/content/MediaView';
import { UploadList } from '@/features/content/UploadList';
import { useUploadQueue } from '@/features/content/useUploadQueue';
import { screenPadding, space } from '@/theme';

const MAX_ITEMS = 10;

export default function CreatorPortfolio() {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const { width } = useWindowDimensions();
  const q = useMyCreatorProfile();
  const queue = useUploadQueue('portfolio', { max: 1 });
  const [caption, setCaption] = useState('');
  const [platform, setPlatform] = useState<Platform | null>(null);
  const [postUrl, setPostUrl] = useState('');
  const [rights, setRights] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<PortfolioItemDTO | null>(null);

  const items = q.data?.portfolio ?? [];
  const size = Math.floor((Math.min(width, 520) - screenPadding * 2 - space.sm * 2) / 3);
  const pending = queue.items[0];

  const resetForm = () => {
    queue.reset();
    setCaption('');
    setPlatform(null);
    setPostUrl('');
    setRights(false);
    setError(null);
  };

  const add = async () => {
    const uploadId = queue.uploadIds[0];
    if (!uploadId || !pending) return;
    if (!rights) {
      setError('Confirm you own this content or have permission to share it.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const profile = await api.post<MyCreatorProfileDTO>('/v1/creator/portfolio', {
        uploadId,
        format: pending.file.kind === 'video' ? 'video' : 'image',
        platform,
        caption: caption.trim() || null,
        publicPostUrl: postUrl.trim() || null,
        rightsConfirmed: true,
      });
      qc.setQueryData(qk.myCreator, profile);
      toast('Added to your portfolio');
      resetForm();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (item: PortfolioItemDTO) => {
    if (!(await confirm({ title: 'Remove this example?', confirmLabel: 'Remove', destructive: true }))) return;
    try {
      const profile = await api.del<MyCreatorProfileDTO>(`/v1/creator/portfolio/${item.id}`);
      if (profile) qc.setQueryData(qk.myCreator, profile);
      else void q.refetch();
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };

  return (
    <Screen
      footer={
        pending ? (
          <Button label="Add to portfolio" onPress={add} loading={saving} disabled={!queue.uploadIds.length || queue.busy} />
        ) : items.length < MAX_ITEMS ? (
          <Button label="Choose photo or video" variant="secondary" icon={Images} onPress={() => queue.pick('both')} />
        ) : undefined
      }
    >
      <Stack.Screen options={{ title: 'Portfolio' }} />
      {q.isLoading ? (
        <LoadingState />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <View style={{ gap: space.lg }}>
          <Text muted>
            Show your best work. Add at least 3 examples ({items.length} of 3 added, up to {MAX_ITEMS}).
          </Text>
          {pending ? (
            <Card>
              <View style={{ gap: space.md }}>
                <Text variant="heading">New example</Text>
                <UploadList items={queue.items} onRetry={queue.retry} onRemove={() => resetForm()} error={queue.pickError} />
                {error ? <Banner tone="danger" body={error} /> : null}
                <Field label="Caption" optional value={caption} onChangeText={setCaption} maxLength={300} />
                <View style={{ gap: space.sm }}>
                  <FieldLabel label="Posted on" optional />
                  <OptionGroup options={PLATFORMS.map((p) => ({ value: p, label: PLATFORM_LABELS[p] }))} value={platform} onChange={(v) => setPlatform(v as Platform)} />
                </View>
                <Field label="Link to the public post" optional autoCapitalize="none" keyboardType="url" placeholder="https://" value={postUrl} onChangeText={setPostUrl} />
                <Checkbox checked={rights} onChange={setRights} label="I own this content or have permission to share it" />
              </View>
            </Card>
          ) : queue.pickError ? (
            <Banner tone="warning" body={queue.pickError} />
          ) : null}
          {items.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {items.map((it, i) => (
                <View key={it.id} style={{ width: size }}>
                  <Thumb uri={it.url} isVideo={it.format === 'video'} size={size} label={`Portfolio item ${i + 1}${it.caption ? `: ${it.caption}` : ''}`} onPress={() => setViewing(it)} />
                  <View style={{ position: 'absolute', top: 2, end: 2 }}>
                    <IconButton icon={Trash2} label={`Remove portfolio item ${i + 1}`} onPress={() => remove(it)} />
                  </View>
                </View>
              ))}
            </View>
          ) : !pending ? (
            <EmptyState icon={Images} title="No examples yet" body="Choose photos or videos from your library. Businesses look at these first." />
          ) : null}
        </View>
      )}
      <MediaViewer item={viewing ? { uri: viewing.url, mimeType: viewing.format === 'video' ? 'video/mp4' : 'image/jpeg', caption: viewing.caption } : null} onClose={() => setViewing(null)} />
    </Screen>
  );
}
