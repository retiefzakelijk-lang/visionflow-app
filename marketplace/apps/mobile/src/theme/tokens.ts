/**
 * Design tokens (spec §5). Starting tokens, centralised so brand changes are one edit.
 * Spacing follows an 8-point system (with 4 for tight gaps).
 */
export const colors = {
  navy900: '#102B46',
  navy800: '#173B5E',
  navy100: '#E6ECF2',
  navy50: '#F1F4F8',
  coral500: '#FF6B52',
  coral100: '#FFE7E2',
  cream50: '#FAF7F0',
  surface: '#FFFFFF',
  surfaceMuted: '#F4F1EA',
  textPrimary: '#1D2935',
  textSecondary: '#687581',
  textInverse: '#FFFFFF',
  border: '#E8E3DA',
  borderStrong: '#D5CEC2',
  success: '#1D8065',
  successBg: '#E5F3EE',
  warning: '#B7791F',
  warningBg: '#FBF1E1',
  danger: '#C44747',
  dangerBg: '#FBEAEA',
  info: '#173B5E',
  infoBg: '#E6ECF2',
  overlay: 'rgba(16, 43, 70, 0.45)',
} as const;

export type ColorToken = keyof typeof colors;

export const space = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 48,
} as const;

/** Horizontal screen margin (spec: 20–24px). */
export const screenPadding = space.xl;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 18,
  pill: 999,
} as const;

/** Minimum touch target (WCAG / platform guidance). */
export const touchTarget = 44;
export const buttonHeight = 52;

/**
 * Type scale (spec §5.2). One family (platform system sans) with clear weights.
 * Text is rendered with allowFontScaling (default) so Dynamic Type works.
 */
export const type = {
  display: { fontSize: 28, lineHeight: 34, fontWeight: '700' },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: '600' },
  bodyStrong: { fontSize: 15, lineHeight: 22, fontWeight: '600' },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400' },
  small: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
  smallStrong: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '500' },
  amount: { fontSize: 30, lineHeight: 36, fontWeight: '700' },
} as const;

export type TypeVariant = keyof typeof type;

export const shadow = {
  /** Light elevation only for overlays (spec §5.3). */
  overlay: {
    shadowColor: '#102B46',
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
} as const;

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'accent';

export const toneColors: Record<Tone, { fg: string; bg: string }> = {
  neutral: { fg: colors.textSecondary, bg: colors.surfaceMuted },
  info: { fg: colors.info, bg: colors.infoBg },
  success: { fg: colors.success, bg: colors.successBg },
  warning: { fg: colors.warning, bg: colors.warningBg },
  danger: { fg: colors.danger, bg: colors.dangerBg },
  accent: { fg: '#B23A26', bg: colors.coral100 },
};
