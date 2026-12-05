import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { TaskDetailScreen } from '@/features/task-detail/TaskDetailScreen';
import { defaultLocale, isAppLocale } from '@/i18n/routing';

export async function generateMetadata({
  params,
}: {
  params: { locale: string; id: string };
}): Promise<Metadata> {
  const locale = isAppLocale(params.locale) ? params.locale : defaultLocale;
  const t = await getTranslations({ locale, namespace: 'app.nav' });
  return { title: t('tasks') };
}

export default function TaskDetailPage({ params }: { params: { id: string } }) {
  return <TaskDetailScreen taskId={params.id} />;
}
