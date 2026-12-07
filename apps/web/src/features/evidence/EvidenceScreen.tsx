'use client';

import { useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { localePath } from '@/i18n/routing';
import type { AppLocale } from '@/i18n/routing';
import { ZhihuCard } from '@/ui/ZhihuCard';
import { colors } from '@/ui/theme';
import { VisualHeader } from '@/ui/VisualHeader';
import { CLIENT_DOCS, CLIENT_META, CLIENT_STATS, CLIENT_TOPICS, filterDocs, topicLabel } from '@/zhihu/browser';
import { TASK_KNOWLEDGE_BY_ID } from '@/zhihu/curation';
import { toKnowledgeTaskId } from '@/zhihu/task-id';

/**
 * 证据库（`/evidence`）：把「我们到底从知乎拿了什么」摊开给用户看。
 *
 * 这是产品对「AI 一本正经胡说」的正面回应 —— 每一条建议都能点回原文，
 * 每一条都标了作者与赞同数，用户可以自己判断值不值得信。
 *
 * 数据来自 `index.json`（客户端轻量索引：标题/作者/赞同/摘要，约 60KB），
 * 全文留在服务端 `dataset.json`，只由 `/api/ask` 检索。这样首屏不会因为 200KB 全文变卡。
 */
export function EvidenceScreen() {
  const t = useTranslations('evidence');
  const tZhihu = useTranslations('zhihu');
  const locale = useLocale() as AppLocale;
  const zh = locale === 'zh';
  const searchParams = useSearchParams();
  // `?task=ut_03`（也兼容 `?task=03`）：从任务详情的「查看全部来源」进来时只看该任务的条目。
  const taskFilter = toKnowledgeTaskId(searchParams.get('task'));
  const [query, setQuery] = useState('');
  const [topic, setTopic] = useState<string | null>(null);

  const taskMeta = taskFilter ? TASK_KNOWLEDGE_BY_ID.get(taskFilter) : undefined;

  const docs = useMemo(() => {
    const base = taskFilter
      ? CLIENT_DOCS.filter((doc) => doc.task_ids.includes(taskFilter))
      : filterDocs(query, topic);
    return [...base].sort((a, b) => b.relevance - a.relevance || b.voteup - a.voteup);
  }, [query, taskFilter, topic]);

  const topicKeys = Object.keys(CLIENT_TOPICS);
  // 采集日期取索引自带的 `generated_at`，不写死——写死的日期迟早和语料对不上。
  const collectedOn = CLIENT_META.generated_at.slice(0, 10);

  return (
    <Stack spacing={2} className="cm-page-help">
      <VisualHeader backHref={localePath(locale, '/home')} trailing="Demo" />
      <header>
        <Typography variant="h1" component="h1">
          {t('title')}
        </Typography>
        <Typography variant="body2" sx={{ color: colors.muted, mt: 0.5 }}>
          {t('subtitle')}
        </Typography>
      </header>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 1,
          p: 1.5,
          borderRadius: 2,
          backgroundColor: colors.zhihuSoft,
          border: '1px solid #DCE6F5',
        }}
      >
        {[
          { value: CLIENT_META.docs, label: t('statDocs') },
          { value: CLIENT_STATS.authors, label: t('statAuthors') },
          { value: CLIENT_META.topics, label: t('statTopics') },
        ].map((stat) => (
          <Box key={stat.label} sx={{ textAlign: 'center' }}>
            <Typography sx={{ fontSize: '1.25rem', fontWeight: 700, color: colors.zhihu, lineHeight: 1.2 }}>
              {stat.value}
            </Typography>
            <Typography variant="caption" sx={{ color: colors.muted }}>
              {stat.label}
            </Typography>
          </Box>
        ))}
      </Box>

      {taskMeta ? (
        <Alert
          severity="info"
          sx={{ backgroundColor: colors.celadonSoft, color: colors.celadon }}
          action={
            <Button component={Link} href={localePath(locale, '/evidence')} color="inherit" size="small">
              {t('taskFilterAll')}
            </Button>
          }
        >
          {t('taskFilterLine', {
            label: zh ? taskMeta.label_zh : taskMeta.label_en,
            count: docs.length,
          })}
        </Alert>
      ) : (
        <>
          <TextField
            fullWidth
            size="small"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('searchPlaceholder')}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchRoundedIcon sx={{ fontSize: 18, color: colors.muted }} />
                </InputAdornment>
              ),
            }}
            inputProps={{ 'aria-label': t('searchLabel') }}
          />

          <Stack
            direction="row"
            spacing={1}
            useFlexGap
            flexWrap="wrap"
            role="group"
            aria-label={t('topicFilterLabel')}
          >
            <Chip
              label={t('topicAll')}
              onClick={() => setTopic(null)}
              color={topic === null ? 'primary' : 'default'}
              variant={topic === null ? 'filled' : 'outlined'}
              size="small"
            />
            {topicKeys.map((key) => (
              <Chip
                key={key}
                label={topicLabel(key, zh ? 'zh' : 'en')}
                onClick={() => setTopic(key)}
                color={topic === key ? 'primary' : 'default'}
                variant={topic === key ? 'filled' : 'outlined'}
                size="small"
              />
            ))}
          </Stack>
        </>
      )}

      <Typography variant="caption" sx={{ color: colors.muted }}>
        {t('countLine', { count: docs.length, date: collectedOn })}
      </Typography>

      {docs.length === 0 ? (
        <Box
          sx={{
            p: 2,
            borderRadius: 2,
            border: `1px dashed ${colors.border}`,
            textAlign: 'center',
          }}
        >
          <Typography variant="body2" sx={{ color: colors.muted }}>
            {taskFilter ? tZhihu('sectionEmpty') : t('empty')}
          </Typography>
        </Box>
      ) : (
        <Stack spacing={1.25}>
          {docs.map((doc) => (
            <ZhihuCard
              key={doc.doc_id}
              item={{
                doc_id: doc.doc_id,
                title: zh ? doc.title : (doc.title_en ?? doc.title),
                url: doc.url,
                author: zh || !/[\u4e00-\u9fff]/.test(doc.author) ? doc.author : 'Zhihu user',
                // 英文界面不展示中文作者简介；作者名本身是专有名词，拉丁名保留。
                author_headline: zh ? doc.author_headline : '',
                content_type: doc.content_type,
                voteup: doc.voteup,
                snippet: zh ? doc.excerpt : (doc.summary_en ?? doc.excerpt),
              }}
            />
          ))}
        </Stack>
      )}
    </Stack>
  );
}
