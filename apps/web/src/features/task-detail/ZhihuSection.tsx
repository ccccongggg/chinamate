'use client';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { localePath } from '@/i18n/routing';
import type { AppLocale } from '@/i18n/routing';
import { CitationList } from '@/ui/CitationList';
import { colors } from '@/ui/theme';
import { docsForTaskClient } from '@/zhihu/browser';
import { toKnowledgeTaskId } from '@/zhihu/task-id';

/**
 * 任务详情里的社区经验：**要点 + 出处**，不再罗列知乎卡片。
 *
 * 判断依据：这个产品是给外国人用的，知乎原文他们既不会点、也读不懂。
 * 展示原文卡片只增加阅读负担，真正需要传递的是「这些说法有出处，不是编的」。
 * 所以这里只保留两件事：
 *   1) 归纳后的要点（每条对应一条来源，第一条句子就是这条帖子的核心主张）；
 *   2) 一行一条的出处列表，点进去才是原文。
 */

/** 取首句并截断：要点要能一眼扫完，不能变成另一堵墙。 */
function firstSentence(text: string, max = 118) {
  const match = text.match(/^(.{0,200}?[.!?。！？])(\s|$)/);
  const first = (match?.[1] ?? text).trim();
  if (first.length <= max) return first;
  const cut = first.slice(0, max - 1);
  const boundary = cut.lastIndexOf(' ');
  // 英文尽量断在空格上，别把单词劈成 "ac…"。
  return `${(boundary > max * 0.6 ? cut.slice(0, boundary) : cut).trimEnd()}…`;
}

/** 同一件事被多篇帖子重复讲，只留一条，避免三条要点说的是同一句话。 */
function signature(text: string) {
  return text.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]/g, '').slice(0, 30);
}

export function ZhihuSection({ taskId, limit = 3 }: { taskId: string; limit?: number }) {
  const t = useTranslations('zhihu');
  const locale = useLocale() as AppLocale;
  const zh = locale === 'zh';
  const knowledgeTaskId = toKnowledgeTaskId(taskId);
  const docs = knowledgeTaskId
    ? [...docsForTaskClient(knowledgeTaskId)].sort((a, b) => b.relevance - a.relevance || b.voteup - a.voteup)
    : [];

  const titleOf = (doc: (typeof docs)[number]) => (zh ? doc.title : (doc.title_en ?? doc.title));
  const pointOf = (doc: (typeof docs)[number]) => (zh ? doc.excerpt : (doc.summary_en ?? doc.excerpt));

  const points: { doc: (typeof docs)[number]; text: string }[] = [];
  for (const doc of docs) {
    const text = firstSentence(pointOf(doc));
    if (!text) continue;
    const sig = signature(text);
    if (points.some((point) => signature(point.text) === sig)) continue;
    points.push({ doc, text });
    if (points.length >= limit) break;
  }

  return (
    <section aria-labelledby="zhihu-title">
      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 0.5 }}>
        <Typography variant="h4" component="h2" id="zhihu-title">
          {t('summaryTitle')}
        </Typography>
        <Box sx={{ flex: 1 }} />
        {docs.length > 0 ? (
          <Typography variant="caption" sx={{ color: colors.muted }}>
            {t('postsCount', { count: docs.length })}
          </Typography>
        ) : null}
      </Stack>

      {points.length === 0 ? (
        <>
          <Typography variant="caption" sx={{ color: colors.muted, display: 'block', mb: 1 }}>
            {t('sectionNote')}
          </Typography>
          <Box
            sx={{
              p: 1.75,
              borderRadius: '14px',
              border: `1px dashed ${colors.border}`,
              backgroundColor: colors.surface,
            }}
          >
            <Typography variant="body2" sx={{ color: colors.muted }}>
              {t('sectionEmpty')}
            </Typography>
          </Box>
        </>
      ) : (
        <>
          <Typography variant="caption" sx={{ color: colors.muted, display: 'block', mb: 1 }}>
            {t('summaryNote', { count: docs.length })}
          </Typography>

          <Card>
            <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
              <Stack spacing={1.25}>
                {points.map(({ doc, text }, index) => (
                  <Stack key={doc.doc_id} direction="row" spacing={1} alignItems="flex-start">
                    <Typography
                      component="a"
                      href={doc.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      sx={{
                        flex: '0 0 auto',
                        fontSize: '0.6875rem',
                        fontWeight: 700,
                        color: colors.celadon,
                        lineHeight: '1.6',
                        textDecoration: 'none',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      [{index + 1}]
                    </Typography>
                    <Typography variant="body2" sx={{ lineHeight: 1.65, color: colors.ink }}>
                      {text}
                    </Typography>
                  </Stack>
                ))}
              </Stack>
            </CardContent>
          </Card>

          <Typography
            variant="caption"
            sx={{ display: 'block', mt: 1.5, mb: 0.75, color: colors.muted, fontWeight: 600 }}
          >
            {t('sourcesLabel')}
          </Typography>
          <CitationList
            items={points.map(({ doc }, index) => ({
              id: doc.doc_id,
              index: index + 1,
              title: titleOf(doc),
              url: doc.url,
            }))}
          />
        </>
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
