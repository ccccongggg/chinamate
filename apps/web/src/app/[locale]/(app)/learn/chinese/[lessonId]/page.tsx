import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ChineseLessonScreen } from '@/features/learn/ChineseLessonScreen';
import { defaultLocale, isAppLocale } from '@/i18n/routing';

export async function generateMetadata({
  params,
}: {
  params: { locale: string; lessonId: string };
}): Promise<Metadata> {
  const locale = isAppLocale(params.locale) ? params.locale : defaultLocale;
  const t = await getTranslations({ locale, namespace: 'lesson' });
  return { title: t('title') };
}

export default function ChineseLessonPage({ params }: { params: { lessonId: string } }) {
  return (
    <Suspense fallback={null}>
      <ChineseLessonScreen lessonId={params.lessonId} />
    </Suspense>
  );
}
