import type { ReactNode } from 'react';
import { I18nManager, Pressable, StyleSheet, View } from 'react-native';
import { ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react-native';
import { colors, space, touchTarget } from '@/theme';
import { Text } from './Text';

export function Section({ title, action, children, subtitle }: { title: string; subtitle?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <View style={{ gap: space.md }}>
      <View style={styles.sectionHead}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="heading" accessibilityRole="header">
            {title}
          </Text>
          {subtitle ? (
            <Text variant="small" muted>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {action}
      </View>
      {children}
    </View>
  );
}

export function Row({ children, gap = space.sm, style, accessibilityLabel }: { children: ReactNode; gap?: number; style?: object; accessibilityLabel?: string }) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]} accessible={!!accessibilityLabel} accessibilityLabel={accessibilityLabel}>
      {children}
    </View>
  );
}

export function Divider() {
  return <View style={styles.divider} />;
}

/** Label / value pair used in term summaries. */
export function KeyValue({ label, value, last }: { label: string; value: ReactNode; last?: boolean }) {
  return (
    <View style={[styles.kv, !last && styles.kvBorder]} accessible>
      <Text variant="small" muted style={{ flex: 2 }}>
        {label}
      </Text>
      <View style={{ flex: 3, alignItems: 'flex-end' }}>
        {typeof value === 'string' || typeof value === 'number' ? (
          <Text variant="bodyStrong" align="right">
            {value}
          </Text>
        ) : (
          value
        )}
      </View>
    </View>
  );
}

/** Direction-aware forward chevron (flips for RTL). */
export function ChevronForward({ size = 18, color = colors.textSecondary }: { size?: number; color?: string }) {
  const Icon = I18nManager.isRTL ? ChevronLeft : ChevronRight;
  return <Icon size={size} color={color} />;
}

export function ListRow({
  icon: Icon,
  label,
  detail,
  onPress,
  destructive,
  trailing,
}: {
  icon?: LucideIcon;
  label: string;
  detail?: string;
  onPress?: () => void;
  destructive?: boolean;
  trailing?: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.listRow, pressed && { backgroundColor: colors.navy50 }]}
    >
      {Icon ? <Icon size={20} color={destructive ? colors.danger : colors.navy800} strokeWidth={1.8} /> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="body" color={destructive ? colors.danger : undefined}>
          {label}
        </Text>
        {detail ? (
          <Text variant="small" muted>
            {detail}
          </Text>
        ) : null}
      </View>
      {trailing ?? (onPress && !destructive ? <ChevronForward /> : null)}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sectionHead: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md },
  divider: { height: 1, backgroundColor: colors.border },
  kv: { flexDirection: 'row', gap: space.md, paddingVertical: space.sm + 2, alignItems: 'flex-start' },
  kvBorder: { borderBottomWidth: 1, borderBottomColor: colors.border },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: touchTarget + 8,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
});
