import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { TaskListScreen } from '@/features/tasks/TaskListScreen';
import { defaultLocale, isAppLocale } from '@/i18n/routing';

export async function generateMetadata({
  params,
}: {
  params: { locale: string };
}): Promise<Metadata> {
  const locale = isAppLocale(params.locale) ? params.locale : defaultLocale;
  const t = await getTranslations({ locale, namespace: 'app.nav' });
  return { title: t('tasks') };
}

export default function TasksPage() {
  return (
    <Suspense fallback={null}>
      <TaskListScreen />
    </Suspense>
  );
}
