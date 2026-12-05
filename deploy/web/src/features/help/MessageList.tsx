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
import type { FallbackResult } from '@/zhihu/fallback';
import { humanizeReasonKey } from '@/lib/format';
import { localePath } from '@/i18n/routing';
import type { AppLocale } from '@/i18n/routing';
import { SourceCard } from '@/ui/SourceCard';
import { MetaChip } from '@/ui/StatusChip';
import { colors } from '@/ui/theme';
import { ZhihuAnswerCard } from './ZhihuAnswerCard';
import { ZhihuDegradedCard } from './ZhihuDegradedCard';

/** 纯文本条目：用户消息、翻译模式的诚实提示，以及真实后端的结构化回答。 */
export interface ChatTextEntry {
  kind: 'text';
  id: string;
  role: 'user' | 'assistant';
  text: string;
  /**
   * 真实后端（`/assistant/message`）返回的 `AssistantStructured`。
   * 当前版本的回答引擎是 `/api/ask`，不会产生这个字段；保留渲染分支是为了
   * 让那套接口仍可用（历史回放里的引用、建议动作不会因为换引擎而消失）。
   */
  structured?: AssistantMessage;
  failed?: boolean;
}

/** 知乎检索条目：`/api/ask` 的 `ZhihuAnswer` 原样渲染（引用/分歧/官方入口/检索 meta）。 */
export interface ChatZhihuEntry {
  kind: 'zhihu';
  id: string;
  role: 'assistant';
  text: string;
  answer: ZhihuAnswer;
}

/**
 * 降级条目：服务端 `/api/ask` 不可用时，客户端用本地索引兜底给出的
 * 「标题级线索」。**它不是答案**，UI 必须用降级卡渲染，不许冒充正常回答。
 */
export interface ChatZhihuDegradedEntry {
  kind: 'zhihu-degraded';
  id: string;
  role: 'assistant';
  /** 提问原文（降级卡要显示「针对哪个问题」的上下文）。 */
  text: string;
  result: FallbackResult;
}

/**
 * 对话条目用**联合类型**而不是给一个可选字段打补丁：
 * `AssistantStructured` 与 `ZhihuAnswer` 不同构（引用字段、护栏字段全不一样），
 * 硬塞成同一个接口就得做有损转换 —— 那正是「看着有引用其实点不开」的来源。
 */
export type ChatEntry = ChatTextEntry | ChatZhihuEntry | ChatZhihuDegradedEntry;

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
  onRetryZhihu,
}: {
  messages: ChatEntry[];
  taskId?: string;
  onStartTask?: () => void;
  /** 降级卡的「重试」：重新向服务端发一次同样的提问。 */
  onRetryZhihu?: (entryId: string) => void;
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
                {message.kind === 'text' && message.failed ? (
                  <Typography variant="caption" sx={{ display: 'block', mt: 0.5, color: '#FFE1DB' }}>
                    {t('errorBody')}
                  </Typography>
                ) : null}
              </Box>
            </Box>
          );
        }

        // 知乎检索链路：答案自带引用/分歧/官方入口/检索元信息，交给专门的卡片渲染。
        if (message.kind === 'zhihu') {
          return <ZhihuAnswerCard key={message.id} answer={message.answer} />;
        }

        // 降级链路：服务端不可用时的本地兜底，必须用**降级卡**渲染，
        // 绝不能落进下面的正常回答分支（那会让用户以为助手正常作答了）。
        if (message.kind === 'zhihu-degraded') {
          return (
            <ZhihuDegradedCard
              key={message.id}
              result={message.result}
              onRetry={onRetryZhihu ? () => onRetryZhihu(message.id) : undefined}
            />
          );
        }

        const structured = message.structured;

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
