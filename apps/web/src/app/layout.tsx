import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'ChinaMate 华伴',
    template: '%s · ChinaMate',
  },
  description:
    'ChinaMate 华伴 — an AI companion for international students arriving in China. Explainable plans, official sources, one next step at a time.',
  applicationName: 'ChinaMate',
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icon.svg' },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#F3F5F0',
};

/**
 * 根布局只负责 html/body 与全局样式。
 * 语言属性由 `[locale]` 布局上的 `lang` 容器承载，避免在根布局读 cookie 而让整站变成动态渲染。
 */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
