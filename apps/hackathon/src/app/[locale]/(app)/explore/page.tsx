import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ExploreScreen } from '@/features/explore/ExploreScreen';
import { defaultLocale, isAppLocale } from '@/i18n/routing';

export async function generateMetadata({
  params,
}: {
  params: { locale: string };
}): Promise<Metadata> {
  const locale = isAppLocale(params.locale) ? params.locale : defaultLocale;
  const t = await getTranslations({ locale, namespace: 'app.nav' });
  return { title: t('explore') };
}

export default function ExplorePage() {
  return <ExploreScreen />;
}
