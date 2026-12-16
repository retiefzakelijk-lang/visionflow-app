import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FileWarning, Film, X } from 'lucide-react-native';
import { IconButton, Text } from '@/components';
import { colors, radius, space } from '@/theme';

export function VideoPlayer({ uri, height = 420 }: { uri: string; height?: number }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = false;
  });
  return (
    <View style={[styles.videoWrap, { height }]}>
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls allowsFullscreen accessibilityLabel="Submitted video" />
    </View>
  );
}

/** Image or video preview with an unavailable-file fallback. */
export function MediaPreview({ uri, mimeType, height = 320, label }: { uri: string | null; mimeType: string; height?: number; label?: string }) {
  const [failed, setFailed] = useState(false);
  if (!uri || failed) {
    return (
      <View style={[styles.placeholder, { height: Math.min(height, 160) }]}>
        <FileWarning size={22} color={colors.textSecondary} />
        <Text variant="small" muted align="center">
          {uri ? 'This file could not be displayed here.' : 'This file is not available yet.'}
        </Text>
      </View>
    );
  }
  if (mimeType.startsWith('video/')) return <VideoPlayer uri={uri} height={height} />;
  return (
    <Image
      source={{ uri }}
      style={[styles.image, { height }]}
      contentFit="contain"
      onError={() => setFailed(true)}
      accessibilityLabel={label ?? 'Submitted image'}
      accessibilityIgnoresInvertColors
    />
  );
}

/** Square thumbnail for galleries. */
export function Thumb({ uri, isVideo, size, onPress, label }: { uri: string | null; isVideo: boolean; size: number; onPress?: () => void; label: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <Pressable accessibilityRole="imagebutton" accessibilityLabel={label} onPress={onPress} style={[styles.thumb, { width: size, height: size }]}>
      {uri && !isVideo && !failed ? (
        <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" onError={() => setFailed(true)} accessibilityIgnoresInvertColors />
      ) : (
        <View style={styles.thumbIcon}>{isVideo ? <Film size={22} color={colors.navy800} /> : <FileWarning size={20} color={colors.textSecondary} />}</View>
      )}
      {isVideo ? (
        <View style={styles.videoTag}>
          <Text variant="caption" color={colors.textInverse} style={{ fontSize: 10 }}>
            Video
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export function MediaViewer({
  item,
  onClose,
}: {
  item: { uri: string | null; mimeType: string; caption?: string | null } | null;
  onClose: () => void;
}) {
  return (
    <Modal visible={!!item} animationType="fade" onRequestClose={onClose} transparent={false}>
      <SafeAreaView style={{ flex: 1, backgroundColor: '#0B1B2C' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', padding: space.sm }}>
          <IconButton icon={X} label="Close viewer" color={colors.textInverse} onPress={onClose} />
        </View>
        <View style={{ flex: 1, justifyContent: 'center', padding: space.lg, gap: space.lg }}>
          {item ? <MediaPreview uri={item.uri} mimeType={item.mimeType} height={480} /> : null}
          {item?.caption ? (
            <Text variant="body" color={colors.textInverse}>
              {item.caption}
            </Text>
          ) : null}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  videoWrap: { width: '100%', backgroundColor: '#000', borderRadius: radius.md, overflow: 'hidden' },
  image: { width: '100%', borderRadius: radius.md, backgroundColor: colors.surfaceMuted },
  placeholder: {
    width: '100%',
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    padding: space.lg,
  },
  thumb: { borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.navy50 },
  thumbIcon: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  videoTag: { position: 'absolute', bottom: 6, start: 6, backgroundColor: 'rgba(16,43,70,0.75)', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
});
