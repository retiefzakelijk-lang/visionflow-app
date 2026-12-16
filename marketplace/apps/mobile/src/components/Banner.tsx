import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { AlertTriangle, CheckCircle2, FlaskConical, Info, XCircle, type LucideIcon } from 'lucide-react-native';
import { radius, space, toneColors, type Tone } from '@/theme';
import { Text } from './Text';

const defaultIcons: Partial<Record<Tone, LucideIcon>> = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  danger: XCircle,
  neutral: Info,
  accent: Info,
};

export function Banner({
  tone = 'info',
  title,
  body,
  icon,
  children,
}: {
  tone?: Tone;
  title?: string;
  body?: string;
  icon?: LucideIcon;
  children?: ReactNode;
}) {
  const c = toneColors[tone];
  const Icon = icon ?? defaultIcons[tone] ?? Info;
  return (
    <View style={[styles.wrap, { backgroundColor: c.bg }]} accessibilityRole={tone === 'danger' ? 'alert' : 'text'}>
      <Icon size={18} color={c.fg} style={{ marginTop: 2 }} />
      <View style={{ flex: 1, gap: 2 }}>
        {title ? (
          <Text variant="smallStrong" color={c.fg}>
            {title}
          </Text>
        ) : null}
        {body ? <Text variant="small">{body}</Text> : null}
        {children}
      </View>
    </View>
  );
}

/** Shown whenever /v1/config paymentMode is "sandbox". */
export function SandboxBanner({ compact }: { compact?: boolean }) {
  return (
    <Banner
      tone="warning"
      icon={FlaskConical}
      title="Sandbox payment — no real money moves"
      body={compact ? undefined : 'This environment uses a test payment provider. No card is charged and no payout is sent.'}
    />
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', gap: space.md, padding: space.md + 2, borderRadius: radius.md },
});
