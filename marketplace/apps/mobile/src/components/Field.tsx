import { forwardRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { Check } from 'lucide-react-native';
import { colors, radius, space, touchTarget } from '@/theme';
import { Text } from './Text';

export interface FieldProps extends Omit<TextInputProps, 'style'> {
  label: string;
  error?: string;
  hint?: string;
  optional?: boolean;
  prefix?: string;
  suffix?: string;
  trailing?: ReactNode;
}

/** Labelled text input with hint + inline error (spec §21: invalid inputs show inline errors). */
export const Field = forwardRef<TextInput, FieldProps>(function Field(
  { label, error, hint, optional, prefix, suffix, trailing, multiline, ...input },
  ref,
) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.wrap}>
      <Text variant="smallStrong" style={styles.label}>
        {label}
        {optional ? <Text variant="small" muted>{'  '}Optional</Text> : null}
      </Text>
      <View
        style={[
          styles.box,
          multiline && styles.multiBox,
          focused && styles.focused,
          !!error && styles.errorBox,
          input.editable === false && styles.disabled,
        ]}
      >
        {prefix ? (
          <Text variant="body" muted style={styles.affix}>
            {prefix}
          </Text>
        ) : null}
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          accessibilityHint={hint}
          placeholderTextColor="#9AA3AC"
          maxFontSizeMultiplier={1.6}
          multiline={multiline}
          textAlignVertical={multiline ? 'top' : 'center'}
          {...input}
          onFocus={(e) => {
            setFocused(true);
            input.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            input.onBlur?.(e);
          }}
          style={[styles.input, multiline && styles.multiInput]}
        />
        {suffix ? (
          <Text variant="body" muted style={styles.affix}>
            {suffix}
          </Text>
        ) : null}
        {trailing}
      </View>
      {error ? (
        <Text variant="small" color={colors.danger} accessibilityLiveRegion="polite" accessibilityRole="alert">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="small" muted>
          {hint}
        </Text>
      ) : null}
    </View>
  );
});

export function Checkbox({
  checked,
  onChange,
  label,
  error,
  description,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
  error?: string;
  description?: string;
}) {
  return (
    <View style={{ gap: space.xs }}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel={typeof label === 'string' ? label : undefined}
        onPress={() => onChange(!checked)}
        style={styles.checkRow}
      >
        <View style={[styles.checkBox, checked && styles.checkOn, !!error && !checked && { borderColor: colors.danger }]}>
          {checked ? <Check size={16} color={colors.textInverse} strokeWidth={3} /> : null}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          {typeof label === 'string' ? <Text variant="body">{label}</Text> : label}
          {description ? (
            <Text variant="small" muted>
              {description}
            </Text>
          ) : null}
        </View>
      </Pressable>
      {error ? (
        <Text variant="small" color={colors.danger} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export function FieldLabel({ label, optional, error }: { label: string; optional?: boolean; error?: string }) {
  return (
    <View style={{ gap: 2 }}>
      <Text variant="smallStrong">
        {label}
        {optional ? <Text variant="small" muted>{'  '}Optional</Text> : null}
      </Text>
      {error ? (
        <Text variant="small" color={colors.danger} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs + 2 },
  label: { color: colors.textPrimary },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: touchTarget + 4,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: space.md + 2,
  },
  multiBox: { alignItems: 'flex-start', paddingVertical: space.sm },
  focused: { borderColor: colors.navy800 },
  errorBox: { borderColor: colors.danger },
  disabled: { backgroundColor: colors.surfaceMuted },
  input: {
    flex: 1,
    fontSize: 16,
    color: colors.textPrimary,
    paddingVertical: space.md,
    minHeight: touchTarget,
    textAlign: 'auto',
  },
  multiInput: { minHeight: 96, paddingVertical: space.xs },
  affix: { marginHorizontal: space.xs },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, minHeight: touchTarget, paddingVertical: space.xs },
  checkBox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    marginTop: 1,
  },
  checkOn: { backgroundColor: colors.navy900, borderColor: colors.navy900 },
});
