import { StyleSheet, View } from 'react-native';
import { AlertCircle, Inbox, WifiOff, type LucideIcon } from 'lucide-react-native';
import { ApiError, errorMessage } from '@/api/errors';
import { colors, radius, space } from '@/theme';
import { Button } from './Button';
import { Skeleton } from './Skeleton';
import { Text } from './Text';

export function EmptyState({
  title,
  body,
  icon: Icon = Inbox,
  actionLabel,
  onAction,
}: {
  title: string;
  body?: string;
  icon?: LucideIcon;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.wrap} accessibilityRole="summary">
      <View style={styles.iconWrap}>
        <Icon size={26} color={colors.navy800} strokeWidth={1.7} />
      </View>
      <Text variant="heading" align="center">
        {title}
      </Text>
      {body ? (
        <Text variant="body" muted align="center">
          {body}
        </Text>
      ) : null}
      {actionLabel && onAction ? <Button label={actionLabel} variant="secondary" onPress={onAction} style={{ marginTop: space.sm }} /> : null}
    </View>
  );
}

export function ErrorState({ error, onRetry, title }: { error: unknown; onRetry?: () => void; title?: string }) {
  const network = error instanceof ApiError && error.isNetwork;
  const forbidden = error instanceof ApiError && (error.status === 403 || error.status === 404);
  return (
    <View style={styles.wrap} accessibilityRole="alert">
      <View style={[styles.iconWrap, { backgroundColor: colors.dangerBg }]}>
        {network ? <WifiOff size={26} color={colors.danger} /> : <AlertCircle size={26} color={colors.danger} />}
      </View>
      <Text variant="heading" align="center">
        {title ?? (network ? "You're offline" : forbidden ? 'Not available' : "This didn't load")}
      </Text>
      <Text variant="body" muted align="center">
        {errorMessage(error)}
      </Text>
      {onRetry ? <Button label="Try again" variant="secondary" onPress={onRetry} style={{ marginTop: space.sm }} /> : null}
    </View>
  );
}

/** Skeleton list (spec §5.3: skeletons rather than spinners for content lists). */
export function LoadingState({ rows = 3, variant = 'card' }: { rows?: number; variant?: 'card' | 'detail' }) {
  return (
    <View style={{ gap: space.md }} accessibilityLabel="Loading" accessibilityRole="progressbar">
      {variant === 'detail' ? (
        <>
          <Skeleton height={120} radius={radius.lg} />
          <Skeleton height={24} width="60%" />
          <Skeleton height={16} width="90%" />
          <Skeleton height={16} width="80%" />
        </>
      ) : null}
      {Array.from({ length: rows }).map((_, i) => (
        <View key={i} style={styles.skelCard}>
          <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
            <Skeleton height={44} width={44} radius={22} />
            <View style={{ flex: 1, gap: space.sm }}>
              <Skeleton height={14} width="55%" />
              <Skeleton height={12} width="35%" />
            </View>
          </View>
          <Skeleton height={12} width="80%" />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingVertical: space.huge, paddingHorizontal: space.xl, gap: space.sm },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.navy50,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.sm,
  },
  skelCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.lg,
    gap: space.md,
  },
});
