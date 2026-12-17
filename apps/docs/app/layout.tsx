import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { BloxwapSans } from '@bloxwap/font/sans';
import { BloxwapMono } from '@bloxwap/font/mono';
import { Provider } from '@/components/provider';
import { asset, canonical, siteName } from '@/lib/site';
import './global.css';

const defaultTitle = 'Bloxwap Haptic — Haptic feedback for React & React Native';
const description = 'Haptic feedback for React and React Native. Physical taps on iOS, patterns on vibration-capable browsers, Expo Haptics on native, and a target that keeps its original behavior.';
const ogImage = { url: canonical('/og.png'), width: 1200, height: 630, alt: siteName };

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0a0a0a',
  colorScheme: 'dark',
};

export const metadata: Metadata = {
  metadataBase: new URL(canonical('/')),
  title: { default: defaultTitle, template: `%s · ${siteName}` },
  description,
  alternates: { canonical: canonical('/') },
  icons: { icon: [{ url: asset('/icon.svg'), type: 'image/svg+xml' }] },
  openGraph: {
    title: defaultTitle,
    description,
    siteName,
    type: 'website',
    locale: 'en_US',
    url: canonical('/'),
    images: [ogImage],
  },
  twitter: {
    card: 'summary_large_image',
    site: '@bloxwap',
    title: defaultTitle,
    description,
    images: [ogImage],
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en" dir="ltr" className={`${BloxwapSans.variable} ${BloxwapMono.variable} dark`} style={{ colorScheme: 'dark' }} suppressHydrationWarning><body className="flex min-h-screen flex-col antialiased"><a id="docs-skip-link" href="#main-content" className="hig-button skip-link" data-intent="primary">Skip to content</a><Provider>{children}</Provider></body></html>;
}
