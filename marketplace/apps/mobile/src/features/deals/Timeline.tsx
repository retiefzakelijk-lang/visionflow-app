import { StyleSheet, View } from 'react-native';
import { Check } from 'lucide-react-native';
import type { DealDetailDTO } from '@cm/shared';
import { Text } from '@/components';
import { colors, space } from '@/theme';

export function Timeline({ steps }: { steps: DealDetailDTO['timeline'] }) {
  return (
    <View accessibilityRole="list">
      {steps.map((s, i) => {
        const last = i === steps.length - 1;
        const label = `${s.label}: ${s.state === 'done' ? 'done' : s.state === 'current' ? 'current step' : 'upcoming'}`;
        return (
          <View key={s.key} style={styles.row} accessible accessibilityLabel={label}>
            <View style={styles.rail}>
              <View style={[styles.node, s.state === 'done' && styles.done, s.state === 'current' && styles.current]}>
                {s.state === 'done' ? <Check size={12} color={colors.textInverse} strokeWidth={3} /> : null}
              </View>
              {!last ? <View style={[styles.line, s.state === 'done' && { backgroundColor: colors.success }]} /> : null}
            </View>
            <View style={{ flex: 1, paddingBottom: last ? 0 : space.lg }}>
              <Text
                variant={s.state === 'current' ? 'bodyStrong' : 'body'}
                color={s.state === 'upcoming' ? colors.textSecondary : colors.textPrimary}
              >
                {s.label}
              </Text>
              {s.state === 'current' ? (
                <Text variant="caption" color={colors.warning}>
                  Current step
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md },
  rail: { alignItems: 'center', width: 22 },
  node: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  done: { backgroundColor: colors.success, borderColor: colors.success },
  current: { borderColor: colors.warning, borderWidth: 3 },
  line: { flex: 1, width: 2, backgroundColor: colors.border, marginVertical: 2 },
});
