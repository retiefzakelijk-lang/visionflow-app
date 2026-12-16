import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Camera } from 'lucide-react-native';
import type { UploadPurpose } from '@cm/shared';
import { errorMessage } from '@/api';
import { Avatar, Text } from '@/components';
import { pickMedia } from '@/lib/pickers';
import { uploadFile, validateLocalFile } from '@/lib/upload';
import { colors, radius, space } from '@/theme';

/** Single-image picker that uploads immediately and reports the resulting uploadId. */
export function ImageUploadField({
  label,
  purpose,
  currentUrl,
  initials,
  onUploaded,
  shape = 'circle',
}: {
  label: string;
  purpose: UploadPurpose;
  currentUrl?: string | null;
  initials: string;
  onUploaded: (uploadId: string | null) => void;
  shape?: 'circle' | 'square';
}) {
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const choose = async () => {
    setError(null);
    const files = await pickMedia('images');
    if (files === 'denied') {
      setError('Allow photo library access in your device settings to choose an image.');
      return;
    }
    const file = files[0];
    if (!file) return;
    const problem = validateLocalFile(file);
    if (problem) {
      setError(problem);
      return;
    }
    setPreview(file.uri);
    setBusy(true);
    try {
      const { uploadId } = await uploadFile(file, purpose);
      onUploaded(uploadId);
    } catch (e) {
      setError(errorMessage(e));
      setPreview(null);
      onUploaded(null);
    } finally {
      setBusy(false);
    }
  };

  const size = 72;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}. Choose an image`} onPress={choose} disabled={busy} style={{ width: size, height: size }}>
        {preview ? (
          <Image source={{ uri: preview }} style={{ width: size, height: size, borderRadius: shape === 'circle' ? size / 2 : radius.md }} contentFit="cover" />
        ) : (
          <Avatar uri={currentUrl ?? null} initials={initials || '+'} size={size} />
        )}
        <View style={styles.badge}>{busy ? <ActivityIndicator size="small" color={colors.textInverse} /> : <Camera size={14} color={colors.textInverse} />}</View>
      </Pressable>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong">{label}</Text>
        <Text variant="small" muted>
          {busy ? 'Uploading…' : 'JPG, PNG or WebP. Optional.'}
        </Text>
        {error ? (
          <Text variant="small" color={colors.danger}>
            {error}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { position: 'absolute', end: -2, bottom: -2, width: 26, height: 26, borderRadius: 13, backgroundColor: colors.navy900, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.surface },
});
