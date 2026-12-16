import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';
import { colors, screenPadding, space } from '@/theme';

export interface ScreenProps {
  children: ReactNode;
  /** Sticky bottom area for the primary action (thumb reach). */
  footer?: ReactNode;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  edges?: Edge[];
  contentStyle?: StyleProp<ViewStyle>;
  padded?: boolean;
  testID?: string;
}

/**
 * Screen scaffold: warm background, 20pt margins, optional scroll with pull-to-refresh,
 * keyboard avoidance and a sticky footer.
 */
export function Screen({
  children,
  footer,
  scroll = true,
  refreshing,
  onRefresh,
  edges = ['bottom'],
  contentStyle,
  padded = true,
  testID,
}: ScreenProps) {
  const insets = useSafeAreaInsets();
  const body = scroll ? (
    <ScrollView
      testID={testID}
      style={styles.flex}
      contentContainerStyle={[padded && styles.padded, styles.content, contentStyle]}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.navy900} /> : undefined}
    >
      {children}
    </ScrollView>
  ) : (
    <View testID={testID} style={[styles.flex, padded && styles.padded, contentStyle]}>
      {children}
    </View>
  );
  return (
    <SafeAreaView style={styles.root} edges={footer ? edges.filter((e) => e !== 'bottom') : edges}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 64 : 0}>
        {body}
        {footer ? <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.lg) }]}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.cream50 },
  flex: { flex: 1 },
  padded: { paddingHorizontal: screenPadding },
  content: { paddingTop: space.lg, paddingBottom: space.xxxl, gap: space.lg },
  footer: {
    paddingHorizontal: screenPadding,
    paddingTop: space.md,
    backgroundColor: colors.cream50,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: space.sm,
  },
});
