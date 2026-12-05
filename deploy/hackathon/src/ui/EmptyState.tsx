'use client';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import InboxRoundedIcon from '@mui/icons-material/InboxRounded';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import type { ReactNode } from 'react';
import { colors } from './theme';

export interface EmptyStateProps {
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  tone?: 'empty' | 'error';
  icon?: ReactNode;
  compact?: boolean;
}

/** 空态 / 错误态 / 重试：所有页面共用，保证「后端不在也不白屏」。 */
export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondary,
  tone = 'empty',
  icon,
  compact = false,
}: EmptyStateProps) {
  const isError = tone === 'error';
  return (
    <Box
      sx={{
        border: `1px dashed ${colors.border}`,
        borderRadius: 2,
        backgroundColor: isError ? colors.dangerSoft : colors.surface,
        px: 3,
        py: compact ? 3 : 4,
        textAlign: 'center',
      }}
    >
      <Box
        sx={{
          display: 'inline-grid',
          placeItems: 'center',
          width: 44,
          height: 44,
          borderRadius: '50%',
          mb: 1.5,
          backgroundColor: isError ? '#F3D9D4' : colors.celadonSoft,
          color: isError ? colors.danger : colors.celadon,
        }}
      >
        {icon ?? (isError ? <ErrorOutlineRoundedIcon /> : <InboxRoundedIcon />)}
      </Box>
      <Typography variant="h5" component="h2" sx={{ mb: description ? 0.75 : 0 }}>
        {title}
      </Typography>
      {description ? (
        <Typography variant="body2" sx={{ color: colors.muted, maxWidth: 360, mx: 'auto' }}>
          {description}
        </Typography>
      ) : null}
      {actionLabel || secondaryLabel ? (
        <Stack direction="row" spacing={1} justifyContent="center" sx={{ mt: 2 }} useFlexGap flexWrap="wrap">
          {actionLabel ? (
            <Button variant="contained" onClick={onAction} disabled={!onAction}>
              {actionLabel}
            </Button>
          ) : null}
          {secondaryLabel ? (
            <Button variant="text" onClick={onSecondary} disabled={!onSecondary}>
              {secondaryLabel}
            </Button>
          ) : null}
        </Stack>
      ) : null}
    </Box>
  );
}
