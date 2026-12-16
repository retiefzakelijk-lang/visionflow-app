import { forwardRef, useState } from 'react';
import { Pressable, type TextInput } from 'react-native';
import { Eye, EyeOff } from 'lucide-react-native';
import { Field, type FieldProps } from '@/components';
import { colors, touchTarget } from '@/theme';

export const PasswordField = forwardRef<TextInput, FieldProps>(function PasswordField(props, ref) {
  const [visible, setVisible] = useState(false);
  return (
    <Field
      ref={ref}
      {...props}
      secureTextEntry={!visible}
      autoCapitalize="none"
      autoCorrect={false}
      trailing={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={visible ? 'Hide password' : 'Show password'}
          onPress={() => setVisible((v) => !v)}
          style={{ width: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center', marginEnd: -10 }}
        >
          {visible ? <EyeOff size={20} color={colors.textSecondary} /> : <Eye size={20} color={colors.textSecondary} />}
        </Pressable>
      }
    />
  );
});
