import { StyleSheet, View } from 'react-native';
import { Text } from '@/components';
import { colors, radius, space } from '@/theme';

/** Placeholder wordmark (spec §5.1: starting tokens, not a finished logo). */
export function BrandMark({ inverse }: { inverse?: boolean }) {
  return (
    <View style={styles.row} accessibilityRole="header" accessibilityLabel="Creator Marketplace">
      <View style={[styles.mark, inverse && { backgroundColor: colors.surface }]}>
        <View style={[styles.dot, { backgroundColor: colors.coral500 }]} />
        <View style={[styles.bar, { backgroundColor: inverse ? colors.navy900 : colors.surface }]} />
      </View>
      <Text variant="bodyStrong" color={inverse ? colors.textInverse : colors.navy900}>
        Creator Marketplace
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  mark: {
    width: 32,
    height: 32,
    borderRadius: radius.sm + 2,
    backgroundColor: colors.navy900,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 3,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  bar: { width: 10, height: 4, borderRadius: 2 },
});
