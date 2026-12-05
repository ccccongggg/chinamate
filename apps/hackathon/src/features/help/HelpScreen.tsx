'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import Snackbar from '@mui/material/Snackbar';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import SendRoundedIcon from '@mui/icons-material/SendRounded';
import Link from 'next/link';
import type { AssistantMode } from '@cm/contracts';
import { ApiClientError, createRequestId } from '@/lib/fetcher';
import { askZhihu } from '@/lib/zhihu-client';
import { useProfile, useTask, useUpdateTask } from '@/lib/hooks';
import { localePath } from '@/i18n/routing';
import { colors } from '@/ui/theme';
import { MessageList } from './MessageList';
import type { ChatEntry } from './MessageList';

const MODES: AssistantMode[] = ['free_qa', 'task_assist'];

function isMode(value: string | null): value is AssistantMode {
  return value === 'free_qa' || value === 'task_assist';
}

const MODE_PLACEHOLDER: Record<AssistantMode, string> = {
  free_qa: 'placeholderFreeQa',
  task_assist: 'placeholderTaskAssist',
  translate: 'placeholderTranslate',
};

const MODE_BODY: Record<AssistantMode, string> = {
  free_qa: 'modeFreeQaBody',
  task_assist: 'modeTaskAssistBody',
  translate: 'modeTranslateBody',
};

const MODE_LABEL: Record<AssistantMode, string> = {
  free_qa: 'modeFreeQa',
  task_assist: 'modeTaskAssist',
  translate: 'modeTranslate',
};

/**
 * Smart Help：三种模式共用一条结构化回答链路。
 * 从任务详情进入时携带 `?task=<user_task_id>`，横幅显式展示上下文。
 *
 * `embedded`：被浮窗/抽屉包一层时用。外层已经有标题和头像，这里就不再重复渲染 `<header>`，
 * 否则抽屉里会出现两个标题。属性必须保留 —— 主产品的浮窗组件会以 `<HelpScreen embedded />`
 * 调用它，两版共用同一套 UI 代码。
 */
export function HelpScreen({ embedded = false }: { embedded?: boolean } = {}) {
  const t = useTranslations('help');
  const tDetail = useTranslations('taskDetail');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const appLocale = locale === 'zh' ? 'zh' : 'en';
  const searchParams = useSearchParams();

  const modeParam = searchParams.get('mode');
  const initialMode: AssistantMode = isMode(modeParam) ? modeParam : 'free_qa';
  const taskId = searchParams.get('task') ?? undefined;
  // 深链：`/zh/help?q=...` 直接把问题跑出来，方便分享与评审一键体验。
  const prefill = searchParams.get('q');

  const [mode, setMode] = useState<AssistantMode>(initialMode);
  const [messages, setMessages] = useState<ChatEntry[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorKind, setErrorKind] = useState<'rate' | 'generic' | null>(null);
  const [lastText, setLastText] = useState('');
  const [started, setStarted] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const autoSent = useRef(false);

  const taskQuery = useTask(taskId);
  const profileQuery = useProfile();
  const startTask = useUpdateTask(taskId ?? '');
  const task = taskQuery.data;
  const aiLocale = profileQuery.data?.profile.ai_locale ?? appLocale;

  useEffect(() => {
    const next = isMode(modeParam) ? modeParam : 'free_qa';
    setMode(next);
    setMessages([]);
    setErrorKind(null);
  }, [modeParam]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, sending]);

  const examples = useMemo(
    () => [t('example1'), t('example2'), t('example3')],
    [t],
  );

  const send = useCallback(
    async (override?: string) => {
      const text = (override ?? input).trim();
      if (text.length === 0 || sending) return;

      setErrorKind(null);
      setLastText(text);
      const userEntry: ChatEntry = { id: createRequestId(), role: 'user', text };
      setMessages((previous) => [...previous, userEntry]);
      setInput('');
      setSending(true);

      try {
        // 参赛版走真实服务端检索：知乎知识库快照 → 引用 → 护栏，全部由服务端判定。
        const answer = await askZhihu({
          question: text,
          locale: aiLocale === 'zh' ? 'zh' : 'en',
          task_id: mode === 'task_assist' ? taskId ?? null : null,
        });

        setMessages((previous) => [
          ...previous,
          {
            id: createRequestId(),
            role: 'assistant',
            text: answer.answer,
            zhihu: answer,
          },
        ]);
      } catch (error) {
        setMessages((previous) =>
          previous.map((entry) => (entry.id === userEntry.id ? { ...entry, failed: true } : entry)),
        );
        if (error instanceof ApiClientError && error.code === 'RATE_LIMITED') setErrorKind('rate');
        else setErrorKind('generic');
      } finally {
        setSending(false);
      }
    },
    [aiLocale, input, mode, sending, taskId],
  );

  // 深链自动提问：只跑一次，避免 StrictMode 双调用造成重复提问。
  useEffect(() => {
    if (!prefill || autoSent.current) return;
    autoSent.current = true;
    void send(prefill);
  }, [prefill, send]);

  const handleStartTask = () => {
    if (!task) return;
    startTask.mutate(
      { action: 'start', expectedVersion: task.row_version, confirmed: false },
      { onSuccess: () => setStarted(true) },
    );
  };

  const changeMode = (_event: unknown, value: AssistantMode) => {
    setMode(value);
    setMessages([]);
    setErrorKind(null);
  };

  return (
    <Stack spacing={2}>
      {embedded ? null : (
        <header>
          <Typography variant="h2" component="h1">
            {t('title')}
          </Typography>
          <Typography variant="body2" sx={{ color: colors.muted, mt: 0.5 }}>
            {t('subtitle')}
          </Typography>
        </header>
      )}

      {taskId ? (
        task ? (
          <Alert
            severity="info"
            sx={{ backgroundColor: colors.celadonSoft, color: colors.celadon }}
            action={
              <Button
                component={Link}
                href={localePath(appLocale, `/tasks/${task.id}`)}
                color="inherit"
                size="small"
              >
                {tDetail('back')}
              </Button>
            }
          >
            {t('contextBanner', { title: task.title })}
          </Alert>
        ) : taskQuery.isError ? (
          <Alert severity="warning">{t('contextMissing')}</Alert>
        ) : null
      ) : null}

      <Card variant="outlined" sx={{ backgroundColor: colors.surface }}>
        <Tabs
          value={mode}
          onChange={changeMode}
          variant="fullWidth"
          aria-label={t('title')}
          sx={{ borderBottom: `1px solid ${colors.border}`, minHeight: 48 }}
        >
          {MODES.map((item) => (
            <Tab key={item} value={item} label={t(MODE_LABEL[item])} />
          ))}
        </Tabs>
        <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
          <Typography variant="body2" sx={{ color: colors.muted }}>
            {t(MODE_BODY[mode])}
          </Typography>
          {mode === 'task_assist' && !taskId ? (
            <Typography variant="caption" sx={{ color: colors.amber, display: 'block', mt: 0.5 }}>
              {t('taskAssistNeedsTask')}
            </Typography>
          ) : null}
          {mode === 'translate' ? (
            <Typography variant="caption" sx={{ color: colors.muted, display: 'block', mt: 0.5 }}>
              {t('translateHint')}
            </Typography>
          ) : null}
        </CardContent>
      </Card>

      {errorKind ? (
        <Alert
          severity={errorKind === 'rate' ? 'warning' : 'error'}
          action={
            <Button color="inherit" size="small" onClick={() => void send(lastText)}>
              {tCommon('retry')}
            </Button>
          }
        >
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {t('errorTitle')}
          </Typography>
          <Typography variant="caption">
            {errorKind === 'rate' ? t('rateLimited') : t('errorBody')}
          </Typography>
        </Alert>
      ) : null}

      {messages.length === 0 ? (
        <Card variant="outlined" sx={{ backgroundColor: colors.surface }}>
          <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
            <Typography variant="h5" component="h2" sx={{ mb: 0.5 }}>
              {t('emptyTitle')}
            </Typography>
            <Typography variant="body2" sx={{ color: colors.muted, mb: 1 }}>
              {t('emptyBody')}
            </Typography>
            <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
              {examples.map((example) => (
                <Chip
                  key={example}
                  label={example}
                  onClick={() => setInput(example)}
                  variant="outlined"
                  sx={{ height: 'auto', minHeight: 36, py: 0.5, '& .MuiChip-label': { whiteSpace: 'normal' } }}
                />
              ))}
            </Stack>
          </CardContent>
        </Card>
      ) : (
        <MessageList messages={messages} taskId={taskId} onStartTask={task ? handleStartTask : undefined} />
      )}

      {sending ? (
        <Typography variant="caption" sx={{ color: colors.muted }}>
          {t('sending')}
        </Typography>
      ) : null}

      <Box
        component="form"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <Stack spacing={1}>
          <TextField
            fullWidth
            multiline
            minRows={2}
            maxRows={6}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={t(MODE_PLACEHOLDER[mode])}
            inputProps={{ maxLength: 4000, 'aria-label': t(MODE_PLACEHOLDER[mode]) }}
          />
          <Stack direction="row" spacing={1} alignItems="center">
            {messages.length > 0 ? (
              <Button
                variant="text"
                onClick={() => {
                  setMessages([]);
                                setErrorKind(null);
                }}
              >
                {t('clear')}
              </Button>
            ) : null}
            <Box sx={{ flex: 1 }} />
            <Button
              type="submit"
              variant="contained"
              endIcon={<SendRoundedIcon fontSize="small" />}
              disabled={sending || input.trim().length === 0}
            >
              {sending ? t('sending') : t('send')}
            </Button>
          </Stack>
        </Stack>
      </Box>

      <div ref={bottomRef} />

      <Snackbar
        open={started}
        autoHideDuration={2500}
        onClose={() => setStarted(false)}
        message={tDetail('statusUpdated')}
      />
    </Stack>
  );
}
