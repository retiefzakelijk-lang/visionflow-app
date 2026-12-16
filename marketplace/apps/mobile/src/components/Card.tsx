import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius, space } from '@/theme';

export interface CardProps {
  children: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  padded?: boolean;
  tone?: 'default' | 'muted' | 'navy';
  testID?: string;
}

export function Card({ children, onPress, accessibilityLabel, accessibilityHint, style, padded = true, tone = 'default', testID }: CardProps) {
  const toneStyle = tone === 'muted' ? styles.muted : tone === 'navy' ? styles.navy : null;
  if (onPress) {
    return (
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        onPress={onPress}
        style={({ pressed }) => [styles.card, padded && styles.padded, toneStyle, pressed && styles.pressed, style]}
      >
        {children}
      </Pressable>
    );
  }
  return (
    <View testID={testID} style={[styles.card, padded && styles.padded, toneStyle, style]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  padded: { padding: space.lg },
  muted: { backgroundColor: colors.surfaceMuted, borderColor: colors.surfaceMuted },
  navy: { backgroundColor: colors.navy900, borderColor: colors.navy900 },
  pressed: { backgroundColor: colors.navy50 },
});
