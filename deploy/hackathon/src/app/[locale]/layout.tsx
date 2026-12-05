import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, setRequestLocale } from 'next-intl/server';
import { AppBar } from '@/ui/AppBar';
import { BottomNav } from '@/ui/BottomNav';
// ⚠️ DEMO-ONLY：演示态横幅（告知队友数据为假 + 用户路径速览）。删除演示数据时移除本 import 与下方 <DemoBanner />。
import { DemoBanner } from '@/ui/DemoBanner';
import { isAppLocale, locales } from '@/i18n/routing';
import { colors } from '@/ui/colors';
import { Providers } from '../providers';

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: { locale: string };
}) {
  const { locale } = params;
  if (!isAppLocale(locale)) notFound();

  // 允许整棵子树按 locale 静态渲染（落地页 SSG）；(app) 组另有 force-dynamic。
  setRequestLocale(locale);
  const messages = await getMessages();

  return (
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="Asia/Shanghai">
      <div lang={locale} style={{ minHeight: '100dvh', backgroundColor: colors.paper }}>
        <Providers>
          <AppBar />
          <main
            style={{
              maxWidth: 480,
              margin: '0 auto',
              padding: 'calc(56px + env(safe-area-inset-top) + 12px) 16px calc(76px + env(safe-area-inset-bottom))',
            }}
          >
            {/* ⚠️ DEMO-ONLY */}
            {process.env.NEXT_PUBLIC_DEMO_MODE !== '0' ? <DemoBanner /> : null}
            {children}
          </main>
          <BottomNav />
        </Providers>
      </div>
    </NextIntlClientProvider>
  );
}
