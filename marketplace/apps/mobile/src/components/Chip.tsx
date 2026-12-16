import { Pressable, StyleSheet, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { colors, radius, space, toneColors, touchTarget, type Tone } from '@/theme';
import { Text } from './Text';

/** Read-only status/label pill. */
export function StatusChip({ label, tone = 'neutral', icon: Icon }: { label: string; tone?: Tone; icon?: LucideIcon }) {
  const c = toneColors[tone];
  return (
    <View style={[styles.status, { backgroundColor: c.bg }]} accessibilityLabel={label}>
      {Icon ? <Icon size={12} color={c.fg} strokeWidth={2.2} /> : null}
      <Text variant="caption" color={c.fg} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** Selectable filter chip (≥44pt tall touch area). */
export function Chip({
  label,
  selected,
  onPress,
  icon: Icon,
}: {
  label: string;
  selected?: boolean;
  onPress: () => void;
  icon?: LucideIcon;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.hit}
    >
      <View style={[styles.chip, selected ? styles.chipOn : styles.chipOff]}>
        {Icon ? <Icon size={14} color={selected ? colors.textInverse : colors.navy900} /> : null}
        <Text variant="smallStrong" color={selected ? colors.textInverse : colors.navy900} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    alignSelf: 'flex-start',
    paddingHorizontal: space.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  hit: { minHeight: touchTarget, justifyContent: 'center' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.md + 2,
    height: 36,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  chipOn: { backgroundColor: colors.navy900, borderColor: colors.navy900 },
  chipOff: { backgroundColor: colors.surface, borderColor: colors.border },
});
