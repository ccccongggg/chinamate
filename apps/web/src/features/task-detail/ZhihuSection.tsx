'use client';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { localePath } from '@/i18n/routing';
import type { AppLocale } from '@/i18n/routing';
import { ZhihuCard } from '@/ui/ZhihuCard';
import { colors } from '@/ui/theme';
import { docsForTaskClient } from '@/zhihu/browser';
import { toKnowledgeTaskId } from '@/zhihu/task-id';

/**
 * 任务详情里的「知乎上大家怎么说」。
 *
 * 只展示人工策展过的条目（`curation.ts`），并且明确标注是社区经验。
 * 没覆盖的任务就直说没覆盖——这个空白态本身就是产品可信度的一部分。
 *
 * id 映射：调用方可能传契约的 `Task.id`（`ut_03`）也可能传历史的 `task_id`（`03`），
 * 统一经 `toKnowledgeTaskId()` 归一化后再查知识层，避免「明明有内容却显示未覆盖」。
 */
export function ZhihuSection({ taskId, limit = 2 }: { taskId: string; limit?: number }) {
  const t = useTranslations('zhihu');
  const locale = useLocale() as AppLocale;
  const knowledgeTaskId = toKnowledgeTaskId(taskId);
  const docs = knowledgeTaskId
    ? [...docsForTaskClient(knowledgeTaskId)].sort((a, b) => b.relevance - a.relevance || b.voteup - a.voteup)
    : [];
  const shown = docs.slice(0, limit);

  return (
    <section aria-labelledby="zhihu-title">
      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
        <Typography variant="h4" component="h2" id="zhihu-title">
          {t('sectionTitle')}
        </Typography>
        <Box sx={{ flex: 1 }} />
        {docs.length > 0 ? (
          <Typography variant="caption" sx={{ color: colors.muted }}>
            {t('postsCount', { count: docs.length })}
          </Typography>
        ) : null}
      </Stack>

      <Typography variant="caption" sx={{ color: colors.muted, display: 'block', mb: 1 }}>
        {t('sectionNote')}
      </Typography>

      {shown.length === 0 ? (
        <Box
          sx={{
            p: 1.75,
            borderRadius: 2,
            border: `1px dashed ${colors.border}`,
            backgroundColor: colors.surface,
          }}
        >
          <Typography variant="body2" sx={{ color: colors.muted }}>
            {t('sectionEmpty')}
          </Typography>
        </Box>
      ) : (
        <Stack spacing={1.25}>
          {shown.map((doc) => (
            <ZhihuCard
              key={doc.doc_id}
              dense
              item={{
                doc_id: doc.doc_id,
                title: doc.title,
                url: doc.url,
                author: doc.author,
                author_headline: doc.author_headline,
                content_type: doc.content_type,
                voteup: doc.voteup,
                snippet: doc.excerpt,
              }}
            />
          ))}
        </Stack>
      )}

      {docs.length > limit && knowledgeTaskId ? (
        <Button
          component={Link}
          href={`${localePath(locale, '/evidence')}?task=${encodeURIComponent(knowledgeTaskId)}`}
          size="small"
          endIcon={<ArrowForwardRoundedIcon sx={{ fontSize: 16 }} />}
          sx={{ mt: 1, px: 0.5 }}
        >
          {t('seeAll', { count: docs.length })}
        </Button>
      ) : null}
    </section>
  );
}
