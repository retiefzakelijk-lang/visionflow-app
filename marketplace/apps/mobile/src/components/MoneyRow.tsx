import { StyleSheet, View } from 'react-native';
import { formatAED } from '@cm/shared';
import { colors, space } from '@/theme';
import { Text } from './Text';

/**
 * One line of a price breakdown. Amounts are integer fils from the server — display only.
 */
export function MoneyRow({
  label,
  amount,
  note,
  emphasis,
  negative,
  deduction,
  muted,
  strong,
}: {
  label: string;
  amount: number;
  note?: string;
  emphasis?: boolean;
  negative?: boolean;
  /** Shown with a minus sign (e.g. a fee deducted from a payout). */
  deduction?: boolean;
  muted?: boolean;
  /** Large amount without the divider line (the headline row of a breakdown). */
  strong?: boolean;
}) {
  const text = `${(negative || deduction) && amount > 0 ? '− ' : ''}${formatAED(amount)}`;
  return (
    <View style={[styles.row, emphasis && styles.emphasis]} accessible accessibilityLabel={`${label}: ${text}`}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant={emphasis || strong ? 'bodyStrong' : 'body'} muted={muted}>
          {label}
        </Text>
        {note ? (
          <Text variant="small" muted>
            {note}
          </Text>
        ) : null}
      </View>
      <Text variant={emphasis || strong ? 'heading' : 'bodyStrong'} color={muted ? colors.textSecondary : negative ? colors.success : colors.textPrimary}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingVertical: space.sm },
  emphasis: { borderTopWidth: 1, borderTopColor: colors.border, marginTop: space.xs, paddingTop: space.md },
});
