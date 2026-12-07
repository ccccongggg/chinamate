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
import { createRequestId } from '@/lib/fetcher';
import { askZhihu, ZhihuAskError } from '@/lib/zhihu-client';
import { fallbackSearch, type FallbackReason } from '@/zhihu/fallback';
import { useProfile, useTask, useUpdateTask } from '@/lib/hooks';
import { localePath } from '@/i18n/routing';
import { colors } from '@/ui/theme';
import { VisualHeader } from '@/ui/VisualHeader';
import { MessageList } from './MessageList';
import type { ChatEntry, ChatTextEntry, ChatZhihuDegradedEntry } from './MessageList';
import { useLocalHistory } from './useLocalHistory';

const MODES: AssistantMode[] = ['free_qa', 'task_assist', 'translate'];

function isMode(value: string | null): value is AssistantMode {
  return value === 'free_qa' || value === 'task_assist' || value === 'translate';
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

/** 只有这几种状态值得单独提示；其余一律「暂时不可用」。 */
function isRateLimited(error: unknown): boolean {
  return error instanceof ZhihuAskError ? error.status === 429 : false;
}

/**
 * 把失败归类成兜底检索能展示的「降级原因」。
 *
 * 分类不是为了好看，而是让用户知道**该做什么**：
 * 限流（429）要等一会儿，网络断了要检查网络，服务端 5xx 是我们的锅。
 */
function fallbackReasonOf(error: unknown): FallbackReason {
  if (error instanceof ZhihuAskError) {
    if (error.status === 429) return 'rate_limit';
    if (error.status === 408 || error.status === 504) return 'timeout';
    if (error.status >= 500) return 'server';
    // status === 0：`fetch` 本身抛错（断网 / DNS / CORS），不是 HTTP 层错误。
    if (error.status === 0) return 'network';
  }
  return 'network';
}

/**
 * 小伴（Smart Help）：三种模式共用一条**服务端检索**回答链路。
 *
 * 【回答引擎只有一个】`/api/ask`（知乎知识库 RAG + 三态护栏）：
 *   - `free_qa` / `task_assist` → `askZhihu({ question, locale, task_id })`；
 *     服务端判定检索命中、风险等级、引用哪几条、要不要只复述社区经验；
 *   - `translate` → **不送检索**。知识层是「在中国怎么做事」的证据库，不是翻译引擎；
 *     把待翻译的表格塞进检索只会得到一堆无关引用。这里给一句诚实的说明，
 *     并引导用户切到自由问答问「这件事怎么办」。
 *
 * 【为什么不再调 `/assistant/message`】它返回 `AssistantStructured`，与 `ZhihuAnswer`
 * 不同构（引用/分歧/护栏字段都不一样）。两套引擎并存 = 两套结论，护栏可能被绕过。
 * `/assistant/*` 的接口、api-client、hooks、demo handler 全部**保留**（真实后端模式有价值），
 * 只是 UI 不再调用。P0 待办：把 `src/zhihu/**` 这套知识层下沉到 `apps/api`，
 * 让单一引擎同时服务真实后端，那时这里换成走 BFF 的同一份契约即可。
 *
 * 【历史】改为本地持久化（`useLocalHistory`），能力不退化：历史 chip + 点击回放 + 新对话。
 * 原因见该文件头注释（`ZhihuAnswer` 硬塞服务端会话表会造成契约漂移）。
 *
 * 【降级】`/api/ask` 失败（断网 / 冷启动 / 5xx / 429 / 超时）时**不装死**：
 * 改用客户端本地索引做一次「标题级」检索（`fallbackSearch`），渲染成
 * **一眼看得出是降级**的卡片（带重试按钮 + 可点原文），没命中就直说
 * 「离线也没有可核对的知乎内容」。降级**不放宽护栏**：高风险问题照样给官方入口。
 * 正常路径（服务端成功）**完全不变**，绝不走兜底。
 *
 * `embedded`：同一个组件有两种外壳——
 * - 整页（`/help`，悬浮按钮 / 任务深链 / 文章提问共用）：自己渲染标题与返回入口；
 * - 嵌入态（预留给未来复用，例如任务详情内联说明）：只渲染内容。
 * 复用同一个组件而不是复制一份，是为了让「改一处文案 / 改一处护栏展示」在两种形态同时生效。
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
  const fromParam = searchParams.get('from');

  /** 只接受本语言下的站内路径，避免 `from` 被用来做开放跳转。 */
  const returnHref = useMemo(() => {
    if (
      fromParam &&
      fromParam.startsWith(`/${appLocale}/`) &&
      !fromParam.startsWith(`/${appLocale}/help`)
    ) {
      return fromParam;
    }
    return localePath(appLocale, '/home');
  }, [appLocale, fromParam]);

  const [mode, setMode] = useState<AssistantMode>(initialMode);
  const [messages, setMessages] = useState<ChatEntry[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorKind, setErrorKind] = useState<'rate' | 'generic' | null>(null);
  const [lastText, setLastText] = useState('');
  const [started, setStarted] = useState(false);
  /** 当前会话 id：`null` 表示「还没落过历史」，第一次回答成功时生成。 */
  const [sessionId, setSessionId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const autoSent = useRef(false);

  const taskQuery = useTask(taskId);
  const profileQuery = useProfile();
  const startTask = useUpdateTask(taskId ?? '');
  const task = taskQuery.data;
  const aiLocale = profileQuery.data?.profile.ai_locale ?? appLocale;

  const {
    ready: historyReady,
    sessions: historySessions,
    saveSession,
    removeSession,
    corrupted: historyCorrupted,
  } = useLocalHistory(taskId);

  useEffect(() => {
    const next = isMode(modeParam) ? modeParam : 'free_qa';
    setMode(next);
    setMessages([]);
    setSessionId(null);
    setErrorKind(null);
  }, [modeParam]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, sending]);

  const examples = useMemo(() => [t('example1'), t('example2'), t('example3')], [t]);

  const resetConversation = useCallback(() => {
    setSessionId(null);
    setMessages([]);
    setInput('');
    setErrorKind(null);
  }, []);

  /** 打开历史会话：条目就是渲染用的结构，引用与护栏原样回放，不做有损转换。 */
  const openSession = useCallback(
    (id: string) => {
      const session = historySessions.find((item) => item.id === id);
      if (!session) return;
      setSessionId(session.id);
      setMessages(session.entries);
      setErrorKind(null);
    },
    [historySessions],
  );

  const send = useCallback(
    async (override?: string, options?: { replaceIds?: string[] }) => {
      const text = (override ?? input).trim();
      if (text.length === 0 || sending) return;

      setErrorKind(null);
      setLastText(text);
      const userEntry: ChatTextEntry = { kind: 'text', id: createRequestId(), role: 'user', text };
      // 重试时把上一条降级卡摘掉，避免同一次提问在对话里出现两张脸。
      const replaceIds = options?.replaceIds ?? [];
      const base =
        replaceIds.length > 0 ? messages.filter((entry) => !replaceIds.includes(entry.id)) : messages;
      setMessages([...base, userEntry]);
      setInput('');

      // 翻译模式：不送检索（不是翻译引擎），但必须给出可操作的下一步，
      // 否则用户会以为「点了发送没反应」。
      if (mode === 'translate') {
        const notice: ChatTextEntry = {
          kind: 'text',
          id: createRequestId(),
          role: 'assistant',
          text: t('translateNoEngine'),
        };
        const withNotice = [...base, userEntry, notice];
        setMessages(withNotice);
        const id = sessionId ?? createRequestId();
        if (sessionId === null) setSessionId(id);
        saveSession(id, withNotice, t('untitled'));
        return;
      }

      const askLocale = aiLocale === 'zh' ? 'zh' : 'en';
      // 任务上下文只来自 `task_assist` 模式；自由问答即使带了 `?task=` 也不该
      // 把答案限死在这个任务的策展条目里。
      const askTaskId = mode === 'task_assist' ? taskId ?? null : null;

      setSending(true);
      try {
        const answer = await askZhihu({
          question: text,
          locale: askLocale,
          task_id: askTaskId,
        });

        const assistantEntry: ChatEntry = {
          kind: 'zhihu',
          id: createRequestId(),
          role: 'assistant',
          text: answer.answer,
          answer,
        };
        const withAnswer = [...base, userEntry, assistantEntry];
        setMessages(withAnswer);
        const id = sessionId ?? createRequestId();
        if (sessionId === null) setSessionId(id);
        saveSession(id, withAnswer, t('untitled'));
      } catch (error) {
        /**
         * 【降级路径】服务端不可用（断网 / 冷启动 / 5xx / 429 / 超时）时，
         * **不能**只弹一个错误框让助手「装死」——评审现场最常见的事故就是这个。
         *
         * 这里改用**客户端本地索引**做一次「标题级」检索（`fallbackSearch`）：
         * - 命中 → 渲染**降级卡**（一眼看得出是降级 + 可点原文 + 可重试）；
         * - 没命中 → 明确说「离线也没有可核对的知乎内容」，同样不装死。
         *
         * 注意降级**不放宽护栏**：高风险问题在降级态照样给官方入口与免责声明。
         */
        try {
          const degradedEntry: ChatZhihuDegradedEntry = {
            kind: 'zhihu-degraded',
            id: createRequestId(),
            role: 'assistant',
            text,
            result: fallbackSearch({
              question: text,
              locale: askLocale,
              task_id: askTaskId,
              reason: fallbackReasonOf(error),
            }),
          };
          const withDegraded = [...base, userEntry, degradedEntry];
          setMessages(withDegraded);
          const id = sessionId ?? createRequestId();
          if (sessionId === null) setSessionId(id);
          saveSession(id, withDegraded, t('untitled'));
        } catch {
          // 兜底自己都炸了（理论上不会：它只读本地索引）：这时才退回错误提示。
          setMessages((previous) =>
            previous.map((entry) =>
              entry.id === userEntry.id && entry.kind === 'text' ? { ...entry, failed: true } : entry,
            ),
          );
          setErrorKind(isRateLimited(error) ? 'rate' : 'generic');
        }
      } finally {
        setSending(false);
      }
    },
    [aiLocale, input, messages, mode, saveSession, sending, sessionId, t, taskId],
  );

  /**
   * 降级卡的「重试」：**重新向服务端发一次同样的提问**（而不是重跑本地兜底）。
   * 服务端恢复了就拿到正常答案；还没恢复就再出一张降级卡——用户始终有下一步。
   */
  const retryZhihu = useCallback(
    (entryId: string) => {
      const entry = messages.find((item) => item.id === entryId);
      const question = entry && entry.kind === 'zhihu-degraded' ? entry.text : lastText;
      if (question.trim().length === 0) return;
      void send(question, { replaceIds: [entryId] });
    },
    [lastText, messages, send],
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
    setSessionId(null);
    setErrorKind(null);
  };

  // 空态下也展示历史区：让用户第一眼知道「聊过的会留在这里、存在本机」，
  // 而不是聊完才发现历史没了。
  const showHistoryCard = historyReady && (historySessions.length > 0 || messages.length === 0);

  return (
    <Stack spacing={2} className="cm-page-help">
      {embedded ? null : (
        <>
          <VisualHeader backHref={returnHref} trailing="Demo" />
          <header>
            <Typography className="cm-eyebrow" component="p">
              {t('eyebrow')}
            </Typography>
            <Typography variant="h1" component="h1" sx={{ mt: 0.75 }}>
              {t('title')}
            </Typography>
            <Typography variant="body2" sx={{ color: colors.muted, mt: 1 }}>
              {t('subtitle')}
            </Typography>
          </header>
        </>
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

      {showHistoryCard ? (
        <Card variant="outlined" sx={{ backgroundColor: colors.surface }}>
          <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
              <Typography variant="subtitle2" component="h2">
                {t('historyTitle')}
              </Typography>
              <Box sx={{ flex: 1 }} />
              {sessionId !== null || messages.length > 0 ? (
                <Button size="small" onClick={resetConversation}>
                  {t('newConversation')}
                </Button>
              ) : null}
            </Stack>

            {historySessions.length === 0 ? (
              <Typography variant="caption" sx={{ color: colors.muted }}>
                {t('historyEmpty')}
              </Typography>
            ) : (
              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                {historySessions.map((session) => (
                  <Chip
                    key={session.id}
                    size="small"
                    clickable
                    label={session.title || t('untitled')}
                    onClick={() => openSession(session.id)}
                    onDelete={
                      session.id === sessionId
                        ? () => {
                            removeSession(session.id);
                            resetConversation();
                          }
                        : undefined
                    }
                    variant={session.id === sessionId ? 'filled' : 'outlined'}
                    sx={{
                      maxWidth: '100%',
                      '& .MuiChip-label': { overflow: 'hidden', textOverflow: 'ellipsis' },
                    }}
                  />
                ))}
              </Stack>
            )}

            <Typography variant="caption" sx={{ color: colors.muted, display: 'block', mt: 1 }}>
              {t('historyLocalNote')}
            </Typography>
            {historyCorrupted ? (
              <Typography variant="caption" sx={{ color: colors.amber, display: 'block', mt: 0.5 }}>
                {t('historyError')}
              </Typography>
            ) : null}
          </CardContent>
        </Card>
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
          {mode === 'task_assist' && taskId ? (
            <Typography variant="caption" sx={{ color: colors.muted, display: 'block', mt: 0.5 }}>
              {t('groundedHint')}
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
        <MessageList
          messages={messages}
          taskId={taskId}
          onStartTask={task ? handleStartTask : undefined}
          onRetryZhihu={retryZhihu}
        />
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
        sx={{
          // 输入区吸底：否则消息一多，用户要一路滚到底才能打字——
          // 这是「聊天」和「表单」最容易被忽略的差别。
          position: 'sticky',
          bottom: 0,
          zIndex: 2,
          mx: -2.5,
          px: 2.5,
          pt: 1.5,
          pb: 'calc(10px + env(safe-area-inset-bottom))',
          backgroundColor: 'rgba(255,255,255,0.78)',
          backdropFilter: 'blur(18px)',
          WebkitBackdropFilter: 'blur(18px)',
          borderTop: '1px solid rgba(22,72,62,0.07)',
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
              <Button variant="text" onClick={resetConversation}>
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
