import { Suspense } from 'react';
import type { Metadata } from 'next';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import { getTranslations } from 'next-intl/server';
import { EvidenceScreen } from '@/features/evidence/EvidenceScreen';
import { defaultLocale, isAppLocale } from '@/i18n/routing';

export async function generateMetadata({
  params,
}: {
  params: { locale: string };
}): Promise<Metadata> {
  const locale = isAppLocale(params.locale) ? params.locale : defaultLocale;
  const t = await getTranslations({ locale, namespace: 'app.nav' });
  return { title: t('evidence') };
}

/**
 * 证据库页：内容全部来自客户端索引（`index.json`），不需要请求后端，
 * 所以这里只包一层 `Suspense` —— `EvidenceScreen` 用了 `useSearchParams`（`?task=`），
 * 没有边界 Next 会在构建期报「CSR bailout」。
 */
export default function EvidencePage() {
  return (
    <Suspense
      fallback={
        <Stack spacing={2} aria-busy="true">
          <Skeleton variant="text" height={40} width="60%" />
          <Skeleton variant="rounded" height={80} />
          <Skeleton variant="rounded" height={120} />
          <Skeleton variant="rounded" height={120} />
        </Stack>
      }
    >
      <EvidenceScreen />
    </Suspense>
  );
}
