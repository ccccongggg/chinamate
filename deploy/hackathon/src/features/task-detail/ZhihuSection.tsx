'use client';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { localePath } from '@/i18n/routing';
import type { AppLocale } from '@/i18n/routing';
import { ZhihuCard } from '@/ui/ZhihuCard';
import { colors } from '@/ui/theme';
import { docsForTaskClient } from '@/zhihu/browser';

/**
 * 任务详情里的「知乎上大家怎么说」。
 *
 * 只展示人工策展过的条目（`curation.ts`），并且明确标注是社区经验。
 * 没覆盖的任务就直说没覆盖——这个空白态本身就是产品可信度的一部分。
 */
export function ZhihuSection({ taskId, limit = 2 }: { taskId: string; limit?: number }) {
  const locale = useLocale() as AppLocale;
  const zh = locale === 'zh';
  const docs = [...docsForTaskClient(taskId)].sort(
    (a, b) => b.relevance - a.relevance || b.voteup - a.voteup,
  );
  const shown = docs.slice(0, limit);

  return (
    <section aria-labelledby="zhihu-title">
      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
        <Typography variant="h4" component="h2" id="zhihu-title">
          {zh ? '知乎上大家怎么说' : 'What Zhihu users say'}
        </Typography>
        <Box sx={{ flex: 1 }} />
        {docs.length > 0 ? (
          <Typography variant="caption" sx={{ color: colors.muted }}>
            {zh ? `${docs.length} 条相关内容` : `${docs.length} posts`}
          </Typography>
        ) : null}
      </Stack>

      <Typography variant="caption" sx={{ color: colors.muted, display: 'block', mb: 1 }}>
        {zh
          ? '来自知乎站内回答与专栏文章，是**别人的经验**，不是官方规定；办理前请以官方来源为准。'
          : "Real posts from Zhihu. This is other people's experience, not an official rule — always confirm with the official source."}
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
            {zh
              ? '知乎知识库暂时没有覆盖这项任务的可靠内容。与其编一条，不如直接去官方渠道确认——右侧「官方来源」就是入口。'
              : 'The Zhihu knowledge base has no reliable coverage for this task yet. Rather than invent one, use the official source listed below.'}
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

      {docs.length > limit ? (
        <Button
          component={Link}
          href={`${localePath(locale, '/evidence')}?task=${taskId}`}
          size="small"
          endIcon={<ArrowForwardRoundedIcon sx={{ fontSize: 16 }} />}
          sx={{ mt: 1, px: 0.5 }}
        >
          {zh ? `查看全部 ${docs.length} 条` : `See all ${docs.length} posts`}
        </Button>
      ) : null}
    </section>
  );
}
