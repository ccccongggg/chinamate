'use client';

import { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import { useTranslations } from 'next-intl';
import type { TaskDetail } from '@cm/contracts';
import { colors } from '@/ui/theme';

/** 一句话摘要：取首句，过长再截断。列表里只露这一行，点开才看全文。 */
function summarize(text: string, max = 74) {
  const match = text.match(/^(.{0,200}?[.!?。！？])(\s|$)/);
  const first = match?.[1] ?? text;
  if (first.length <= max) return first;
  const cut = first.slice(0, max - 1);
  const boundary = cut.lastIndexOf(' ');
  return `${(boundary > max * 0.6 ? cut.slice(0, boundary) : cut).trimEnd()}…`;
}

function storageKeyFor(taskId: string) {
  return `cm.stepProgress.v1:${taskId}`;
}

/**
 * 步骤清单：一句话 + 展开看详情 + 勾选推进进度。
 *
 * 为什么不是一串 1/2/3 的纯文本：任务是「要做的事」，不是「要读的文章」。
 * 一行摘要让人先看清有几件事，勾选给即时反馈，进度条给「在往前推」的感觉。
 * 进度只存在本机（演示版无后端），换设备不同步——这一点在页面上不额外承诺。
 */
export function StepChecklist({ task }: { task: TaskDetail }) {
  const t = useTranslations('taskDetail');
  const steps = [...task.steps].sort((a, b) => a.order - b.order);
  const key = storageKeyFor(task.id);
  const [done, setDone] = useState<number[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setDone(parsed.filter((item) => typeof item === 'number'));
      }
    } catch {
      // 隐私模式/存储被禁用时按「全未完成」处理，不影响阅读。
    }
    setReady(true);
  }, [key]);

  const toggle = (order: number) => {
    setDone((prev) => {
      const next = prev.includes(order) ? prev.filter((item) => item !== order) : [...prev, order];
      try {
        window.localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // 存不进去就算了，本次会话内仍然有效。
      }
      return next;
    });
  };

  if (steps.length === 0) {
    return (
      <Typography variant="body2" sx={{ color: colors.muted }}>
        {t('stepsEmpty')}
      </Typography>
    );
  }

  const doneCount = steps.filter((step) => done.includes(step.order)).length;
  const percent = Math.round((doneCount / steps.length) * 100);
  const allDone = doneCount === steps.length;

  return (
    <Card>
      <CardContent sx={{ p: 2.25, '&:last-child': { pb: 2 } }}>
        <Stack direction="row" alignItems="baseline" spacing={1} sx={{ mb: 0.75 }}>
          <Typography variant="body2" sx={{ fontWeight: 700, color: colors.ink }}>
            {t('stepsProgress', { done: doneCount, total: steps.length })}
          </Typography>
          <Box sx={{ flex: 1 }} />
          <Typography variant="caption" sx={{ color: colors.muted, fontVariantNumeric: 'tabular-nums' }}>
            {percent}%
          </Typography>
        </Stack>

        <LinearProgress
          variant="determinate"
          value={ready ? percent : 0}
          aria-label={t('stepsProgress', { done: doneCount, total: steps.length })}
          sx={{
            height: 6,
            borderRadius: 999,
            mb: 1.75,
            backgroundColor: 'rgba(22,72,62,0.10)',
            '& .MuiLinearProgress-bar': {
              borderRadius: 999,
              backgroundColor: colors.celadon,
            },
          }}
        />

        <Stack component="ol" spacing={0.25} sx={{ m: 0, p: 0, listStyle: 'none' }}>
          {steps.map((step) => {
            const isDone = done.includes(step.order);
            const isOpen = open === step.order;
            return (
              <Stack
                component="li"
                key={step.order}
                direction="row"
                spacing={1.25}
                alignItems="flex-start"
                sx={{ py: 0.75 }}
              >
                <Box
                  component="button"
                  type="button"
                  onClick={() => toggle(step.order)}
                  aria-pressed={isDone}
                  aria-label={t(isDone ? 'stepMarkUndone' : 'stepMarkDone', { index: step.order })}
                  sx={{
                    flex: '0 0 auto',
                    mt: '1px',
                    width: 26,
                    height: 26,
                    p: 0,
                    borderRadius: '50%',
                    display: 'grid',
                    placeItems: 'center',
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    transition: 'background-color 140ms ease, border-color 140ms ease, color 140ms ease',
                    border: isDone ? '1.5px solid ' + colors.celadon : '1.5px solid rgba(22,72,62,0.24)',
                    backgroundColor: isDone ? colors.celadon : 'transparent',
                    color: isDone ? '#fff' : colors.muted,
                    '&:focus-visible': { outline: `2px solid ${colors.celadon}`, outlineOffset: 2 },
                  }}
                >
                  {isDone ? <CheckRoundedIcon sx={{ fontSize: 16 }} /> : step.order}
                </Box>

                <Box
                  component="button"
                  type="button"
                  onClick={() => setOpen(isOpen ? null : step.order)}
                  aria-expanded={isOpen}
                  sx={{
                    flex: 1,
                    minWidth: 0,
                    p: 0,
                    border: 'none',
                    background: 'none',
                    textAlign: 'left',
                    cursor: 'pointer',
                    color: 'inherit',
                    font: 'inherit',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 0.75,
                    '&:focus-visible': { outline: `2px solid ${colors.celadon}`, outlineOffset: 3, borderRadius: 1 },
                  }}
                >
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography
                      variant="body2"
                      sx={{
                        lineHeight: 1.55,
                        color: isDone ? colors.muted : colors.ink,
                        textDecoration: isDone ? 'line-through' : 'none',
                        textDecorationColor: 'rgba(22,72,62,0.28)',
                        ...(isOpen
                          ? {}
                          : {
                              display: '-webkit-box',
                              WebkitLineClamp: 1,
                              WebkitBoxOrient: 'vertical',
                              overflow: 'hidden',
                            }),
                      }}
                    >
                      {isOpen ? step.text : summarize(step.text)}
                    </Typography>
                    {isOpen ? (
                      <Typography
                        variant="caption"
                        sx={{ display: 'block', mt: 0.5, color: colors.muted, lineHeight: 1.6 }}
                      >
                        {t('stepDetailHint')}
                      </Typography>
                    ) : null}
                  </Box>
                  <ExpandMoreRoundedIcon
                    sx={{
                      fontSize: 18,
                      color: colors.muted,
                      mt: '1px',
                      flex: '0 0 auto',
                      transform: isOpen ? 'rotate(180deg)' : 'none',
                      transition: 'transform 160ms ease',
                    }}
                  />
                </Box>
              </Stack>
            );
          })}
        </Stack>

        {allDone ? (
          <Stack
            direction="row"
            spacing={0.75}
            alignItems="center"
            sx={{
              mt: 1.25,
              px: 1.5,
              py: 1,
              borderRadius: '14px',
              backgroundColor: colors.celadonSoft,
              color: colors.ink,
            }}
          >
            <CheckRoundedIcon sx={{ fontSize: 16, color: colors.celadon }} />
            <Typography sx={{ fontSize: '0.75rem', fontWeight: 600 }}>{t('stepsAllDone')}</Typography>
          </Stack>
        ) : null}
      </CardContent>
    </Card>
  );
}
