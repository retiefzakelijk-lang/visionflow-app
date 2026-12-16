import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { buttonHeight, colors, radius, space, touchTarget } from '@/theme';
import { Text } from './Text';

export type ButtonVariant = 'primary' | 'secondary' | 'destructive' | 'ghost' | 'accent';

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  icon?: LucideIcon;
  size?: 'md' | 'sm';
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  trailing?: ReactNode;
}

const palette: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
  primary: { bg: colors.navy900, fg: colors.textInverse, border: colors.navy900 },
  accent: { bg: colors.coral500, fg: colors.navy900, border: colors.coral500 },
  secondary: { bg: colors.surface, fg: colors.navy900, border: colors.borderStrong },
  destructive: { bg: colors.surface, fg: colors.danger, border: colors.border },
  ghost: { bg: 'transparent', fg: colors.navy900, border: 'transparent' },
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  icon: Icon,
  size = 'md',
  accessibilityHint,
  style,
  testID,
  trailing,
}: ButtonProps) {
  const p = palette[variant];
  const inactive = disabled || loading;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight: size === 'md' ? buttonHeight : touchTarget,
          paddingHorizontal: size === 'md' ? space.xl : space.lg,
          backgroundColor: p.bg,
          borderColor: p.border,
          opacity: disabled && !loading ? 0.45 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={p.fg} />
      ) : (
        <View style={styles.row}>
          {Icon ? <Icon size={18} color={p.fg} strokeWidth={2} /> : null}
          <Text variant={size === 'md' ? 'bodyStrong' : 'smallStrong'} color={p.fg} numberOfLines={1}>
            {label}
          </Text>
          {trailing}
        </View>
      )}
    </Pressable>
  );
}

export function IconButton({
  icon: Icon,
  label,
  onPress,
  color = colors.navy900,
  badge,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  color?: string;
  badge?: number;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge ? `${label}, ${badge} unread` : label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.icon, pressed && { backgroundColor: colors.navy50 }]}
    >
      <Icon size={22} color={color} strokeWidth={1.9} />
      {badge ? (
        <View style={styles.badge}>
          <Text variant="caption" color={colors.textInverse} style={{ fontSize: 10, lineHeight: 12 }}>
            {badge > 9 ? '9+' : badge}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  icon: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: 6,
    end: 6,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    backgroundColor: colors.coral500,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
