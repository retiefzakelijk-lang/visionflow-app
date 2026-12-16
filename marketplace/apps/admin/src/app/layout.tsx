import type { Metadata } from 'next';
import type { CSSProperties, ReactNode } from 'react';
import { getPublicConfig } from '@/lib/server-api';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Operations console', template: '%s · Operations console' },
  robots: { index: false, follow: false },
};

const HEX = /^#[0-9a-fA-F]{6}$/;

export default async function RootLayout({ children }: { children: ReactNode }) {
  const config = await getPublicConfig();
  const primary = config?.brand.primaryColor;
  const accent = config?.brand.accentColor;
  const style = {
    ...(primary && HEX.test(primary) ? { '--brand-primary': primary } : {}),
    ...(accent && HEX.test(accent) ? { '--brand-accent': accent } : {}),
  } as CSSProperties;
  return (
    <html lang="en" dir="ltr" style={style}>
      <body>{children}</body>
    </html>
  );
}
