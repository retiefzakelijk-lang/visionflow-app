import { Text as RNText, type TextProps, type TextStyle } from 'react-native';
import { colors, type, type TypeVariant } from '@/theme';

export interface AppTextProps extends TextProps {
  variant?: TypeVariant;
  color?: string;
  align?: TextStyle['textAlign'];
  muted?: boolean;
}

/** All app text. Font scaling stays on (Dynamic Type), capped to protect layouts. */
export function Text({ variant = 'body', color, align, muted, style, ...rest }: AppTextProps) {
  return (
    <RNText
      maxFontSizeMultiplier={1.8}
      {...rest}
      style={[
        type[variant] as TextStyle,
        { color: color ?? (muted ? colors.textSecondary : colors.textPrimary), textAlign: align ?? 'auto', writingDirection: 'auto' },
        style,
      ]}
    />
  );
}
