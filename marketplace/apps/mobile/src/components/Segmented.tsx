import { Pressable, StyleSheet, View } from 'react-native';
import { colors, radius, space, touchTarget } from '@/theme';
import { Text } from './Text';

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View style={styles.wrap} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.label}
            onPress={() => onChange(o.value)}
            style={[styles.item, on && styles.on]}
          >
            <Text variant="smallStrong" color={on ? colors.navy900 : colors.textSecondary} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Single- or multi-select set of option chips (used instead of dropdowns). */
export function OptionGroup<T extends string>({
  options,
  value,
  onChange,
  multiple,
}: {
  options: readonly { value: T; label: string }[];
  value: T | T[] | null | undefined;
  onChange: (v: T | T[]) => void;
  multiple?: boolean;
}) {
  const selected = Array.isArray(value) ? value : value ? [value] : [];
  return (
    <View style={styles.options} accessibilityRole={multiple ? undefined : 'radiogroup'}>
      {options.map((o) => {
        const on = selected.includes(o.value);
        return (
          <Pressable
            key={o.value}
            accessibilityRole={multiple ? 'checkbox' : 'radio'}
            accessibilityState={multiple ? { checked: on } : { selected: on }}
            accessibilityLabel={o.label}
            onPress={() => {
              if (multiple) onChange(on ? selected.filter((v) => v !== o.value) : [...selected, o.value]);
              else onChange(o.value);
            }}
            style={styles.optHit}
          >
            <View style={[styles.opt, on ? styles.optOn : null]}>
              <Text variant="smallStrong" color={on ? colors.textInverse : colors.navy900}>
                {o.label}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', backgroundColor: colors.surfaceMuted, borderRadius: radius.md, padding: 3 },
  item: { flex: 1, minHeight: touchTarget - 4, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm + 2, paddingHorizontal: space.xs },
  on: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  options: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.sm },
  optHit: { minHeight: touchTarget, justifyContent: 'center' },
  opt: {
    paddingHorizontal: space.md + 2,
    height: 36,
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  optOn: { backgroundColor: colors.navy900, borderColor: colors.navy900 },
});
