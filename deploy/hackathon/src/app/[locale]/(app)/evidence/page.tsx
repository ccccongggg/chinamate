import { Suspense } from 'react';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import { EvidenceScreen } from '@/features/evidence/EvidenceScreen';

export const metadata = {
  title: '知乎知识库 · 华伴',
};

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
