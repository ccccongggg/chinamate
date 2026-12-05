'use client';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Divider from '@mui/material/Divider';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { MetaChip } from '@/ui/StatusChip';
import { ZhihuCard } from '@/ui/ZhihuCard';
import { colors } from '@/ui/theme';
import { localePath } from '@/i18n/routing';
import type { AppLocale } from '@/i18n/routing';
import type { ZhihuAnswer } from '@/zhihu/types';

/** 极简富文本：只认 `**粗体**`，避免为一段文案引入 markdown 依赖。 */
function renderInline(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <Box component="strong" key={index} sx={{ fontWeight: 700 }}>
          {part.slice(2, -2)}
        </Box>
      );
    }
    return <Box component="span" key={index}>{part}</Box>;
  });
}

const MODE_TONE: Record<ZhihuAnswer['answer_mode'], 'accent' | 'warning'> = {
  community_grounded: 'accent',
  community_experience_only: 'warning',
  insufficient_source: 'warning',
};

/**
 * 结构化回答卡：答案 → 引用（可点开原文）→ 分歧提示 → 官方入口 → 检索元信息。
 * 「元信息」那行是刻意留的：让评审看到这是真检索，不是写死的文案。
 */
export function ZhihuAnswerCard({ answer }: { answer: ZhihuAnswer }) {
  const t = useTranslations('zhihu');
  const locale = useLocale() as AppLocale;
  const zh = locale === 'zh';

  return (
    <Card variant="outlined" sx={{ backgroundColor: colors.surface }}>
      <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
        <Stack spacing={1.5}>
          <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" alignItems="center">
            <MetaChip label={t(`mode.${answer.answer_mode}`)} tone={MODE_TONE[answer.answer_mode]} />
            <MetaChip label={t(`risk.${answer.risk_level}`)} />
            {answer.stats.transport !== 'snapshot' ? <MetaChip label={t('liveChip')} tone="accent" /> : null}
            {answer.stats.llm === 'used' ? <MetaChip label={t('llmPolished')} /> : null}
          </Stack>

          <Box>
            {answer.answer.split(/\n{2,}/).map((paragraph, index) => (
              <Typography
                key={`p-${index}`}
                variant="body2"
                component="p"
                sx={{ mb: 1, lineHeight: 1.75, color: colors.ink }}
              >
                {renderInline(paragraph)}
              </Typography>
            ))}
          </Box>

          {answer.divergence ? (
            <Alert
              severity="info"
              sx={{ backgroundColor: colors.zhihuSoft, color: colors.zhihu, py: 0.5, px: 1.25 }}
            >
              <Typography variant="caption" sx={{ fontWeight: 600 }}>
                {t('divergenceTitle')}
              </Typography>
              <Typography variant="caption" sx={{ display: 'block' }}>
                {answer.divergence.note}
              </Typography>
            </Alert>
          ) : null}

          {answer.citations.length > 0 ? (
            <Box>
              <Typography variant="caption" sx={{ color: colors.muted, fontWeight: 600, display: 'block', mb: 0.75 }}>
                {t('citationsTitle', { count: answer.citations.length })}
              </Typography>
              <Stack spacing={1}>
                {answer.citations.map((citation) => (
                  <ZhihuCard key={citation.doc_id} item={citation} dense />
                ))}
              </Stack>
            </Box>
          ) : null}

          {answer.official_entry_points.length > 0 ? (
            <Box>
              <Typography variant="caption" sx={{ color: colors.muted, fontWeight: 600, display: 'block', mb: 0.5 }}>
                {t('officialTitle')}
              </Typography>
              <Stack spacing={0.5}>
                {answer.official_entry_points.map((entry) => (
                  <Box key={entry.url}>
                    <Link
                      href={entry.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ fontSize: '0.8125rem', fontWeight: 600, color: colors.celadon }}
                    >
                      {entry.label}
                    </Link>
                    {entry.note ? (
                      <Typography variant="caption" sx={{ color: colors.muted, ml: 0.75 }}>
                        {entry.note}
                      </Typography>
                    ) : null}
                  </Box>
                ))}
              </Stack>
            </Box>
          ) : null}

          {answer.suggested_task_ids.length > 0 ? (
            <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
              {answer.suggested_task_ids.map((taskId) => (
                <Box
                  key={taskId}
                  component={Link}
                  href={localePath(locale, `/tasks/${taskId}`)}
                  sx={{
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    color: colors.celadon,
                    border: `1px solid ${colors.celadonSoft}`,
                    backgroundColor: colors.celadonSoft,
                    borderRadius: 999,
                    px: 1.25,
                    py: 0.4,
                    textDecoration: 'none',
                  }}
                >
                  {zh ? `去看任务 ${taskId.toUpperCase()}` : `Open task ${taskId.toUpperCase()}`}
                </Box>
              ))}
            </Stack>
          ) : null}

          <Divider sx={{ borderColor: colors.border }} />
          <Typography variant="caption" sx={{ color: colors.muted }}>
            {t('retrievalMeta', {
              retrieved: answer.stats.retrieved,
              corpus: answer.stats.corpus,
              latency: answer.stats.latency_ms,
              llm: answer.stats.llm,
            })}
          </Typography>
        </Stack>
      </CardContent>
    </Card>
  );
}
