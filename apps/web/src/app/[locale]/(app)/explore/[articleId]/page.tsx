import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ArticleScreen } from '@/features/explore/ArticleScreen';
import { defaultLocale, isAppLocale } from '@/i18n/routing';

export async function generateMetadata({
  params,
}: {
  params: { locale: string; articleId: string };
}): Promise<Metadata> {
  const locale = isAppLocale(params.locale) ? params.locale : defaultLocale;
  const t = await getTranslations({ locale, namespace: 'articleDetail' });
  return { title: t('title') };
}

export default function ArticlePage({ params }: { params: { articleId: string } }) {
  return (
    <Suspense fallback={null}>
      <ArticleScreen articleId={params.articleId} />
    </Suspense>
  );
}
