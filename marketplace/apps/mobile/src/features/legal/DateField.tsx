import { useState } from 'react';
import { Field, type FieldProps } from '@/components';
import { formatIsoTyping, validateIsoDate, type DateRule } from '@/lib/dates';

/** Date input that formats as YYYY-MM-DD while typing and explains a bad date straight away. */
export function DateField({ rule = 'any', value, onChangeText, error, ...rest }: Omit<FieldProps, 'value' | 'onChangeText'> & { value: string; onChangeText: (v: string) => void; rule?: DateRule }) {
  const [touched, setTouched] = useState(false);
  const live = validateIsoDate(value, rule, touched);
  return (
    <Field
      {...rest}
      value={value}
      onChangeText={(t) => onChangeText(formatIsoTyping(t))}
      onBlur={() => setTouched(true)}
      error={error || live || undefined}
      placeholder="YYYY-MM-DD"
      keyboardType="number-pad"
      maxLength={10}
    />
  );
}
