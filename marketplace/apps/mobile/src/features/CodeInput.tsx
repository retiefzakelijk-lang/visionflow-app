import { useRef } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Text } from '@/components';
import { colors, radius, space } from '@/theme';

/** Six-digit one-time code input (single hidden field, six visual boxes). */
export function CodeInput({ value, onChange, error, autoFocus }: { value: string; onChange: (v: string) => void; error?: string; autoFocus?: boolean }) {
  const ref = useRef<TextInput>(null);
  const digits = value.padEnd(6, ' ').slice(0, 6).split('');
  return (
    <View style={{ gap: space.sm }}>
      <Pressable onPress={() => ref.current?.focus()} accessibilityLabel="Verification code" accessibilityHint="Enter the 6-digit code">
        <View style={styles.row} pointerEvents="none">
          {digits.map((d, i) => (
            <View key={i} style={[styles.box, i === Math.min(value.length, 5) && styles.active, !!error && styles.err]}>
              <Text variant="title">{d.trim()}</Text>
            </View>
          ))}
        </View>
      </Pressable>
      <TextInput
        ref={ref}
        value={value}
        onChangeText={(t) => onChange(t.replace(/\D/g, '').slice(0, 6))}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        maxLength={6}
        autoFocus={autoFocus}
        accessibilityLabel="Verification code"
        style={styles.hidden}
        testID="otp-input"
      />
      {error ? (
        <Text variant="small" color={colors.danger} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.sm, justifyContent: 'space-between' },
  box: {
    flex: 1,
    maxWidth: 52,
    height: 56,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  active: { borderColor: colors.navy800, borderWidth: 1.5 },
  err: { borderColor: colors.danger },
  hidden: { position: 'absolute', opacity: 0.01, height: 1, width: 1 },
});
