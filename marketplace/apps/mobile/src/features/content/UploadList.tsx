import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Film, RotateCcw, Trash2 } from 'lucide-react-native';
import { Banner, IconButton, Text } from '@/components';
import { formatBytes, formatDuration } from '@/lib/format';
import { colors, radius, space } from '@/theme';
import type { QueuedFile } from './useUploadQueue';

export function UploadList({ items, onRetry, onRemove, error }: { items: QueuedFile[]; onRetry: (k: string) => void; onRemove: (k: string) => void; error?: string | null }) {
  return (
    <View style={{ gap: space.sm }}>
      {error ? <Banner tone="warning" body={error} /> : null}
      {items.map((it) => (
        <View key={it.key} style={styles.row} accessible accessibilityLabel={`${it.file.name}, ${it.status === 'done' ? 'uploaded' : it.status === 'error' ? 'failed' : `uploading ${Math.round(it.progress * 100)} percent`}`}>
          <View style={styles.thumb}>
            {it.file.kind === 'image' ? (
              <Image source={{ uri: it.file.uri }} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
            ) : (
              <Film size={20} color={colors.navy800} />
            )}
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text variant="smallStrong" numberOfLines={1}>
              {it.file.name}
            </Text>
            <Text variant="caption" muted>
              {[it.file.size ? formatBytes(it.file.size) : null, it.file.durationSeconds ? formatDuration(it.file.durationSeconds) : null].filter(Boolean).join(' · ') || it.file.mimeType}
            </Text>
            {it.status === 'uploading' ? (
              <View style={styles.bar}>
                <View style={[styles.fill, { width: `${Math.max(5, Math.round(it.progress * 100))}%` }]} />
              </View>
            ) : it.status === 'error' ? (
              <Text variant="caption" color={colors.danger}>
                {it.error}
              </Text>
            ) : (
              <Text variant="caption" color={colors.success}>
                Uploaded
              </Text>
            )}
          </View>
          {it.status === 'error' ? <IconButton icon={RotateCcw} label={`Retry ${it.file.name}`} onPress={() => onRetry(it.key)} /> : null}
          {it.status !== 'uploading' ? <IconButton icon={Trash2} label={`Remove ${it.file.name}`} color={colors.danger} onPress={() => onRemove(it.key)} /> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: space.sm,
  },
  thumb: { width: 52, height: 52, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: colors.navy50, alignItems: 'center', justifyContent: 'center' },
  bar: { height: 4, borderRadius: 2, backgroundColor: colors.surfaceMuted, overflow: 'hidden' },
  fill: { height: 4, backgroundColor: colors.navy800 },
});
