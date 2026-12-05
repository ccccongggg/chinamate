'use client';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Link from 'next/link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useLocale, useTranslations } from 'next-intl';
import type { AssistantMessage, SuggestedAction } from '@cm/contracts';
import type { ZhihuAnswer } from '@/zhihu/types';
import { humanizeReasonKey } from '@/lib/format';
import { localePath } from '@/i18n/routing';
import type { AppLocale } from '@/i18n/routing';
import { SourceCard } from '@/ui/SourceCard';
import { MetaChip } from '@/ui/StatusChip';
import { colors } from '@/ui/theme';
import { ZhihuAnswerCard } from './ZhihuAnswerCard';

export interface ChatEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  structured?: AssistantMessage;
  zhihu?: ZhihuAnswer;
  failed?: boolean;
}

function confidenceLabel(value: AssistantMessage['confidence']): string {
  if (typeof value === 'number') return `${Math.round(value * 100)}%`;
  return value;
}

/**
 * 消息列表：AI 回答必须区分「有来源（引用卡）」与「待确认（醒目横幅）」，
 * `suggested_actions` 只渲染为按钮，点击才生效——绝不自动执行。
 */
export function MessageList({
  messages,
  taskId,
  onStartTask,
}: {
  messages: ChatEntry[];
  taskId?: string;
  onStartTask?: () => void;
}) {
  const t = useTranslations('help');
  const tReasons = useTranslations('reasons');
  const locale = useLocale();
  const appLocale: AppLocale = locale === 'zh' ? 'zh' : 'en';

  const reasonText = (reasonKey: string | null | undefined): string | null => {
    if (!reasonKey) return null;
    const shortKey = reasonKey.replace(/^reason\./, '');
    if (tReasons.has(shortKey)) return tReasons(shortKey);
    return humanizeReasonKey(reasonKey);
  };

  const renderAction = (action: SuggestedAction) => {
    const label = action.label ?? action.type;
    const url = typeof action.payload?.url === 'string' ? action.payload.url : null;

    if (action.type === 'open_url' && url) {
      return (
        <Button key={`${action.type}-${url}`} component="a" href={url} target="_blank" rel="noopener noreferrer" size="small" variant="outlined">
          {label}
        </Button>
      );
    }
    if (action.type === 'update_profile') {
      return (
        <Button key={action.type} component={Link} href={localePath(appLocale, '/settings')} size="small" variant="outlined">
          {label}
        </Button>
      );
    }
    if (action.type === 'mark_in_progress' && taskId && onStartTask) {
      return (
        <Button key={`${action.type}-${action.task_id ?? taskId}`} size="small" variant="contained" onClick={onStartTask}>
          {label}
        </Button>
      );
    }
    if (taskId) {
      const suffix = action.type === 'view_sources' ? '#sources' : '';
      return (
        <Button
          key={`${action.type}-${action.task_id ?? taskId}`}
          component={Link}
          href={`${localePath(appLocale, `/tasks/${action.task_id ?? taskId}`)}${suffix}`}
          size="small"
          variant="text"
        >
          {label}
        </Button>
      );
    }
    return (
      <Button key={`${action.type}-disabled`} size="small" variant="text" disabled title={t('actionUnavailable')}>
        {label}
      </Button>
    );
  };

  return (
    <Stack spacing={2}>
      {messages.map((message) => {
        if (message.role === 'user') {
          return (
            <Box key={message.id} sx={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Box
                sx={{
                  maxWidth: '86%',
                  backgroundColor: colors.celadon,
                  color: '#FFFFFF',
                  borderRadius: '14px 14px 4px 14px',
                  px: 1.75,
                  py: 1.25,
                }}
              >
                <Typography variant="caption" sx={{ display: 'block', color: 'rgba(255,255,255,0.72)', mb: 0.25 }}>
                  {t('you')}
                </Typography>
                <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>
                  {message.text}
                </Typography>
                {message.failed ? (
                  <Typography variant="caption" sx={{ display: 'block', mt: 0.5, color: '#FFE1DB' }}>
                    {t('errorBody')}
                  </Typography>
                ) : null}
              </Box>
            </Box>
          );
        }

        const structured = message.structured;

        // 知乎检索链路：结构化答案自带引用/分歧/官方入口/检索元信息，单独渲染。
        if (message.zhihu) {
          return <ZhihuAnswerCard key={message.id} answer={message.zhihu} />;
        }

        return (
          <Card key={message.id} variant="outlined" sx={{ backgroundColor: colors.surface }}>
            <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
              <Stack spacing={1.25}>
                <Typography variant="caption" sx={{ color: colors.muted, fontWeight: 600 }}>
                  {t('assistant')}
                </Typography>

                {structured ? (
                  <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" alignItems="center">
                    <MetaChip
                      label={t(`answerMode.${structured.answer_mode}`)}
                      tone={structured.answer_mode === 'grounded' ? 'accent' : 'warning'}
                    />
                    <MetaChip label={t('confidence', { value: confidenceLabel(structured.confidence) })} />
                  </Stack>
                ) : null}

                {structured?.needs_confirmation ? (
                  <Alert severity="warning" sx={{ py: 0.75, px: 1.5, backgroundColor: colors.amberSoft, color: '#6B4A18' }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {t('needsConfirmation')}
                    </Typography>
                    <Typography variant="caption" sx={{ display: 'block' }}>
                      {t('needsConfirmationBody')}
                    </Typography>
                    {reasonText(structured.needs_confirmation_reason) ? (
                      <Typography variant="caption" sx={{ display: 'block', mt: 0.25 }}>
                        {t('needsConfirmationReason', {
                          reason: reasonText(structured.needs_confirmation_reason) ?? '',
                        })}
                      </Typography>
                    ) : null}
                  </Alert>
                ) : null}

                <Box>
                  {message.text.split(/\n{2,}/).map((paragraph, index) => (
                    <Typography
                      key={`${message.id}-p-${index}`}
                      variant="body2"
                      sx={{ whiteSpace: 'pre-wrap', mb: 1, lineHeight: 1.7 }}
                    >
                      {paragraph}
                    </Typography>
                  ))}
                </Box>

                {structured && structured.citations.length > 0 ? (
                  <Box>
                    <Typography variant="caption" sx={{ color: colors.muted, fontWeight: 600, display: 'block', mb: 0.75 }}>
                      {t('citationsTitle')}
                    </Typography>
                    <Stack spacing={1}>
                      {structured.citations.map((citation) => (
                        <SourceCard key={`${citation.source_id}-${citation.n ?? ''}`} source={citation} />
                      ))}
                    </Stack>
                  </Box>
                ) : null}

                {structured && structured.official_entry_points && structured.official_entry_points.length > 0 ? (
                  <Box>
                    <Typography variant="caption" sx={{ color: colors.muted, fontWeight: 600, display: 'block', mb: 0.5 }}>
                      {t('officialEntryTitle')}
                    </Typography>
                    <Stack spacing={0.5}>
                      {structured.official_entry_points.map((entry) => (
                        <Link
                          key={entry.url}
                          href={entry.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ fontSize: '0.875rem', minHeight: 32, display: 'inline-block' }}
                        >
                          {entry.label}
                        </Link>
                      ))}
                    </Stack>
                  </Box>
                ) : null}

                {structured && structured.suggested_actions.length > 0 ? (
                  <Box>
                    <Typography variant="caption" sx={{ color: colors.muted, fontWeight: 600, display: 'block' }}>
                      {t('suggestedTitle')}
                    </Typography>
                    <Typography variant="caption" sx={{ color: colors.muted, display: 'block', mb: 0.75 }}>
                      {t('suggestedHint')}
                    </Typography>
                    <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                      {structured.suggested_actions.map((action) => renderAction(action))}
                    </Stack>
                  </Box>
                ) : null}
              </Stack>
            </CardContent>
          </Card>
        );
      })}
    </Stack>
  );
}
