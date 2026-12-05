import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { HelpScreen } from '@/features/help/HelpScreen';
import { defaultLocale, isAppLocale } from '@/i18n/routing';

export async function generateMetadata({
  params,
}: {
  params: { locale: string };
}): Promise<Metadata> {
  const locale = isAppLocale(params.locale) ? params.locale : defaultLocale;
  const t = await getTranslations({ locale, namespace: 'app.nav' });
  return { title: t('help') };
}

export default function HelpPage() {
  return (
    <Suspense fallback={null}>
      <HelpScreen />
    </Suspense>
  );
}
