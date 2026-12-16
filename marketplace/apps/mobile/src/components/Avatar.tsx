import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { colors } from '@/theme';
import { Text } from './Text';

/** Photo avatar with an initials placeholder (also used when the image fails to load). */
export function Avatar({ uri, initials, size = 44, label }: { uri?: string | null; initials: string; size?: number; label?: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [uri]);
  const dim = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View style={[styles.wrap, dim]} accessibilityLabel={label} accessibilityRole={label ? 'image' : undefined}>
      <Text variant={size >= 64 ? 'title' : size >= 48 ? 'heading' : 'smallStrong'} color={colors.navy900}>
        {initials.slice(0, 2).toUpperCase()}
      </Text>
      {uri && !failed ? (
        <Image source={{ uri }} style={[StyleSheet.absoluteFill, dim]} contentFit="cover" transition={150} onError={() => setFailed(true)} accessibilityIgnoresInvertColors />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.navy100, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
