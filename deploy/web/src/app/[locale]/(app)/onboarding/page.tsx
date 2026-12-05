import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { OnboardingFlow } from '@/features/onboarding/OnboardingFlow';
import { defaultLocale, isAppLocale } from '@/i18n/routing';

export async function generateMetadata({
  params,
}: {
  params: { locale: string };
}): Promise<Metadata> {
  const locale = isAppLocale(params.locale) ? params.locale : defaultLocale;
  const t = await getTranslations({ locale, namespace: 'onboarding' });
  return { title: t('title') };
}

export default function OnboardingPage() {
  return <OnboardingFlow />;
}
