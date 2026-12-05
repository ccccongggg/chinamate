import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SettingsScreen } from '@/features/settings/SettingsScreen';
import { defaultLocale, isAppLocale } from '@/i18n/routing';

export async function generateMetadata({
  params,
}: {
  params: { locale: string };
}): Promise<Metadata> {
  const locale = isAppLocale(params.locale) ? params.locale : defaultLocale;
  const t = await getTranslations({ locale, namespace: 'app.nav' });
  return { title: t('settings') };
}

export default function SettingsPage() {
  return <SettingsScreen />;
}
