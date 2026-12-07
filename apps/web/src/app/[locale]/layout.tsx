import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, setRequestLocale } from 'next-intl/server';
import { AppBar } from '@/ui/AppBar';
import { AssistantOrb } from '@/ui/AssistantOrb';
import { BottomNav } from '@/ui/BottomNav';
import { StatusBar } from '@/ui/StatusBar';
import { RouteFeedback } from '@/ui/RouteFeedback';
// ⚠️ DEMO-ONLY：演示态横幅（告知队友数据为假 + 用户路径速览）。删除演示数据时移除本 import 与下方 <DemoBanner />。
import { DemoBanner } from '@/ui/DemoBanner';
import { isAppLocale, locales } from '@/i18n/routing';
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
      <Providers>
        <div lang={locale} className="cm-stage">
          <div className="cm-device">
            <div className="cm-screen">
              <div className="cm-scroll">
                <div className="cm-app-bg">
                  <main className="cm-app-shell">
                    {/* ⚠️ DEMO-ONLY */}
                    {process.env.NEXT_PUBLIC_DEMO_MODE !== '0' ? <DemoBanner /> : null}
                    {children}
                  </main>
                </div>
              </div>
              <StatusBar locale={locale} />
              <RouteFeedback />
              <AppBar />
              <BottomNav />
              {/* 助手常驻浮窗：点开才是对话，关掉回到原页面（不丢浏览位置） */}
              <AssistantOrb />
            </div>
          </div>
        </div>
      </Providers>
    </NextIntlClientProvider>
  );
}
