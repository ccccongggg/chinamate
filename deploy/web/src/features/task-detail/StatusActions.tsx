'use client';

import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import Snackbar from '@mui/material/Snackbar';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { ACTIONS_REQUIRING_CONFIRMATION } from '@cm/contracts';
import type { TaskAction, TaskDetail } from '@cm/contracts';
import { ApiClientError } from '@/lib/fetcher';
import { usePostponeTask, useUpdateTask } from '@/lib/hooks';
import { queryKeys } from '@/lib/query-keys';
import { localePath } from '@/i18n/routing';
import { colors } from '@/ui/theme';

const KNOWN_ACTIONS: TaskAction[] = [
  'start',
  'complete',
  'mark_not_applicable',
  'reopen',
  'postpone',
  'confirm_applicable',
  'reactivate',
];

const CONFIRM_COPY: Record<
  'complete' | 'mark_not_applicable' | 'reopen' | 'confirm_applicable',
  { title: string; body: string }
> = {
  complete: { title: 'completeTitle', body: 'completeBody' },
  mark_not_applicable: { title: 'notApplicableTitle', body: 'notApplicableBody' },
  reopen: { title: 'reopenTitle', body: 'reopenBody' },
  confirm_applicable: { title: 'confirmApplicableTitle', body: 'confirmApplicableBody' },
};

type ErrorKind = 'blocked' | 'conflict' | 'generic';

/**
 * 状态操作：动作列表**只来自服务端 `allowed_actions`**（前端不自拼状态机）。
 * 需要二次确认的动作先弹窗；前置阻塞返回 422 时提供显式 override。
 */
export function StatusActions({ task }: { task: TaskDetail }) {
  const t = useTranslations('taskDetail');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const appLocale = locale === 'zh' ? 'zh' : 'en';
  const queryClient = useQueryClient();

  const updateTask = useUpdateTask(task.id);
  const postponeTask = usePostponeTask(task.id);

  const [pendingAction, setPendingAction] = useState<TaskAction | null>(null);
  const [postponeOpen, setPostponeOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [days, setDays] = useState('3');
  const [error, setError] = useState<ErrorKind | null>(null);
  const [saved, setSaved] = useState(false);

  const actions = task.allowed_actions.filter(
    (action): action is TaskAction => (KNOWN_ACTIONS as string[]).includes(action),
  );
  const askAssistant = task.allowed_actions.includes('ask_assistant');

  const handleError = (err: unknown) => {
    if (err instanceof ApiClientError) {
      if (err.code === 'PRECONDITION_BLOCKED') {
        setError('blocked');
        return;
      }
      if (err.code === 'CONFLICT' || err.code === 'ILLEGAL_TRANSITION') {
        setError('conflict');
        void queryClient.invalidateQueries({ queryKey: queryKeys.task(task.id) });
        return;
      }
    }
    setError('generic');
  };

  const runAction = (
    action: TaskAction,
    options: { confirmed?: boolean; override?: boolean; reason?: string } = {},
  ) => {
    setError(null);
    updateTask.mutate(
      {
        action,
        expectedVersion: task.row_version,
        confirmed: options.confirmed ?? false,
        override: options.override ?? false,
        reason: options.reason ?? null,
      },
      {
        onSuccess: () => {
          setPendingAction(null);
          setReason('');
          setSaved(true);
        },
        onError: handleError,
      },
    );
  };

  const requestAction = (action: TaskAction) => {
    if (action === 'postpone') {
      setPostponeOpen(true);
      return;
    }
    if ((ACTIONS_REQUIRING_CONFIRMATION as readonly string[]).includes(action)) {
      setPendingAction(action);
      return;
    }
    runAction(action);
  };

  const submitPostpone = () => {
    const parsed = Number.parseInt(days, 10);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 30) return;
    setError(null);
    postponeTask.mutate(
      { days: parsed, reason: reason.trim() ? reason.trim() : null, expectedVersion: task.row_version },
      {
        onSuccess: () => {
          setPostponeOpen(false);
          setReason('');
          setSaved(true);
        },
        onError: handleError,
      },
    );
  };

  const confirmCopy = pendingAction && pendingAction in CONFIRM_COPY
    ? CONFIRM_COPY[pendingAction as keyof typeof CONFIRM_COPY]
    : null;

  return (
    <section aria-labelledby="actions-title">
      <Typography variant="h4" component="h2" id="actions-title" sx={{ mb: 1 }}>
        {t('actionsTitle')}
      </Typography>

      {error === 'blocked' ? (
        <Alert
          severity="warning"
          sx={{ mb: 1.5 }}
          action={
            pendingAction ? (
              <Button
                color="inherit"
                size="small"
                onClick={() =>
                  runAction(pendingAction, { confirmed: true, override: true, reason: reason.trim() || undefined })
                }
              >
                {t('overrideBlocked')}
              </Button>
            ) : undefined
          }
        >
          {t('blockedWarning')}
        </Alert>
      ) : null}

      {error === 'conflict' ? (
        <Alert severity="info" sx={{ mb: 1.5 }}>
          {t('conflict')}
        </Alert>
      ) : null}

      {error === 'generic' ? (
        <Alert severity="error" sx={{ mb: 1.5 }}>
          {tCommon('errorBody')}
        </Alert>
      ) : null}

      {actions.length === 0 && !askAssistant ? (
        <Typography variant="body2" sx={{ color: colors.muted }}>
          {task.allowed_actions.length === 0 ? t('actionsUnavailable') : t('noActions')}
        </Typography>
      ) : (
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
          {actions.map((action) => (
            <Button
              key={action}
              variant={action === 'complete' || action === 'confirm_applicable' ? 'contained' : 'outlined'}
              color={action === 'mark_not_applicable' ? 'warning' : 'primary'}
              onClick={() => requestAction(action)}
              disabled={updateTask.isPending || postponeTask.isPending}
            >
              {t(`action.${action}`)}
            </Button>
          ))}
          {askAssistant ? (
            <Button
              component={Link}
              href={localePath(appLocale, `/help?task=${encodeURIComponent(task.id)}&mode=task_assist`)}
              variant="text"
            >
              {t('aiCta')}
            </Button>
          ) : null}
        </Stack>
      )}

      <Dialog open={pendingAction !== null} onClose={() => setPendingAction(null)} fullWidth maxWidth="xs">
        <DialogTitle>{confirmCopy ? t(`confirm.${confirmCopy.title}`) : ''}</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ fontSize: '0.875rem' }}>
            {confirmCopy ? t(`confirm.${confirmCopy.body}`) : ''}
          </DialogContentText>
          {pendingAction === 'mark_not_applicable' || pendingAction === 'confirm_applicable' ? (
            <TextField
              fullWidth
              multiline
              minRows={2}
              label={t('confirm.reasonLabel')}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              sx={{ mt: 2 }}
              inputProps={{ maxLength: 2000 }}
            />
          ) : null}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setPendingAction(null)} variant="text">
            {tCommon('cancel')}
          </Button>
          <Button
            onClick={() => {
              if (!pendingAction) return;
              runAction(pendingAction, {
                confirmed: true,
                reason: reason.trim() || undefined,
              });
            }}
            variant="contained"
            disabled={updateTask.isPending}
          >
            {tCommon('confirm')}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={postponeOpen} onClose={() => setPostponeOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>{t('postponeTitle')}</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ fontSize: '0.875rem', mb: 2 }}>{t('postponeBody')}</DialogContentText>
          <Stack spacing={2}>
            <TextField
              type="number"
              label={t('postponeDays')}
              value={days}
              onChange={(event) => setDays(event.target.value)}
              inputProps={{ min: 1, max: 30, inputMode: 'numeric' }}
            />
            <TextField
              fullWidth
              label={t('postponeReason')}
              placeholder={t('postponeReasonPlaceholder')}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              inputProps={{ maxLength: 2000 }}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setPostponeOpen(false)} variant="text">
            {tCommon('cancel')}
          </Button>
          <Button
            onClick={submitPostpone}
            variant="contained"
            disabled={postponeTask.isPending}
          >
            {t('postponeConfirm', { days: Number.parseInt(days, 10) || 0 })}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={saved}
        autoHideDuration={2500}
        onClose={() => setSaved(false)}
        message={t('statusUpdated')}
      />
    </section>
  );
}
