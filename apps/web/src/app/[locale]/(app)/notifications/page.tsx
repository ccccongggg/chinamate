import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { NotificationsScreen } from '@/features/notifications/NotificationsScreen';
import { defaultLocale, isAppLocale } from '@/i18n/routing';

export async function generateMetadata({
  params,
}: {
  params: { locale: string };
}): Promise<Metadata> {
  const locale = isAppLocale(params.locale) ? params.locale : defaultLocale;
  const t = await getTranslations({ locale, namespace: 'app' });
  return { title: t('notifications') };
}

export default function NotificationsPage() {
  return <NotificationsScreen />;
}
