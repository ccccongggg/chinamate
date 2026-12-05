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
import { useLocale } from 'next-intl';
import { localePath } from '@/i18n/routing';
import type { AppLocale } from '@/i18n/routing';
import { ZhihuCard } from '@/ui/ZhihuCard';
import { colors } from '@/ui/theme';
import {
  CLIENT_DOCS,
  CLIENT_STATS,
  CLIENT_TOPICS,
  filterDocs,
  topicLabel,
} from '@/zhihu/browser';
import { TASK_KNOWLEDGE_BY_ID } from '@/zhihu/curation';

/**
 * 证据库：把「我们到底从知乎拿了什么」摊开给用户看。
 *
 * 这是本产品对「AI 一本正经胡说」的正面回应——每一条内容都能点回原文，
 * 每一条都标了作者与赞同数，用户可以自己判断值不值得信。
 */
export function EvidenceScreen() {
  const locale = useLocale() as AppLocale;
  const zh = locale === 'zh';
  const searchParams = useSearchParams();
  const taskFilter = searchParams.get('task');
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

  return (
    <Stack spacing={2}>
      <header>
        <Typography variant="h2" component="h1">
          {zh ? '知乎知识库' : 'Zhihu knowledge base'}
        </Typography>
        <Typography variant="body2" sx={{ color: colors.muted, mt: 0.5 }}>
          {zh
            ? `产品里每一句「大家都这么做」，都来自这里的原文，可逐条点开核对。`
            : 'Every "this is how people do it" in this product traces back to a real post here.'}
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
          border: `1px solid #DCE6F5`,
        }}
      >
        {[
          { value: CLIENT_STATS.docs, label: zh ? '条真实内容' : 'posts' },
          { value: CLIENT_STATS.authors, label: zh ? '位作者' : 'authors' },
          { value: CLIENT_STATS.topics, label: zh ? '个主题' : 'topics' },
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
            <Button
              component={Link}
              href={localePath(locale, '/evidence')}
              color="inherit"
              size="small"
            >
              {zh ? '看全部' : 'All'}
            </Button>
          }
        >
          {zh
            ? `当前只看「${taskMeta.label_zh}」相关的 ${docs.length} 条`
            : `Showing ${docs.length} posts about "${taskMeta.label_en}"`}
        </Alert>
      ) : (
        <>
          <TextField
            fullWidth
            size="small"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={zh ? '搜签证、手机卡、支付、租房…' : 'Search visa, SIM, payment, renting…'}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchRoundedIcon sx={{ fontSize: 18, color: colors.muted }} />
                </InputAdornment>
              ),
            }}
            inputProps={{ 'aria-label': zh ? '搜索知识库' : 'Search knowledge base' }}
          />

          <Stack
            direction="row"
            spacing={1}
            useFlexGap
            flexWrap="wrap"
            role="group"
            aria-label={zh ? '按主题筛选' : 'Filter by topic'}
          >
            <Chip
              label={zh ? '全部' : 'All'}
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
        {zh
          ? `共 ${docs.length} 条 · 数据来自知乎站内搜索，采集于 2026-12-04，仅作社区经验参考`
          : `${docs.length} posts · collected from Zhihu search on 2026-12-04 · community experience only`}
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
            {zh ? '没有匹配的内容。换个关键词试试。' : 'Nothing matched. Try another keyword.'}
          </Typography>
        </Box>
      ) : (
        <Stack spacing={1.25}>
          {docs.map((doc) => (
            <ZhihuCard
              key={doc.doc_id}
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
    </Stack>
  );
}
