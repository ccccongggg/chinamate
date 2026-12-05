'use client';

import Chip from '@mui/material/Chip';
import { useTranslations } from 'next-intl';
import type { Applicability, RiskLevel, TaskStatus, VerificationStatus } from '@cm/contracts';
import { colors } from './theme';

type ChipTone = 'neutral' | 'accent' | 'positive' | 'warning' | 'danger';

const toneStyles: Record<ChipTone, { bg: string; fg: string; border: string }> = {
  neutral: { bg: '#F1EEE7', fg: colors.muted, border: colors.border },
  accent: { bg: colors.celadonSoft, fg: colors.celadon, border: '#CFE0D9' },
  positive: { bg: colors.celadon, fg: '#FFFFFF', border: colors.celadon },
  warning: { bg: colors.amberSoft, fg: '#8A5410', border: '#EBD3AE' },
  danger: { bg: colors.dangerSoft, fg: colors.danger, border: '#EBC7C1' },
};

export interface MetaChipProps {
  label: string;
  tone?: ChipTone;
  size?: 'small' | 'medium';
}

/** 通用元信息徽标（状态、适用性、风险、核验共用同一套视觉语义）。 */
export function MetaChip({ label, tone = 'neutral', size = 'small' }: MetaChipProps) {
  const style = toneStyles[tone];
  return (
    <Chip
      label={label}
      size={size}
      sx={{
        height: 24,
        fontSize: '0.75rem',
        backgroundColor: style.bg,
        color: style.fg,
        border: `1px solid ${style.border}`,
        '& .MuiChip-label': { px: 1 },
      }}
    />
  );
}

const statusTone: Record<TaskStatus, ChipTone> = {
  needs_confirmation: 'warning',
  to_do: 'accent',
  in_progress: 'positive',
  completed: 'neutral',
  not_applicable: 'neutral',
};

export function StatusChip({ status }: { status: TaskStatus }) {
  const t = useTranslations('status');
  return <MetaChip label={t(status)} tone={statusTone[status]} />;
}

const applicabilityTone: Record<Applicability, ChipTone> = {
  applies: 'accent',
  needs_confirmation: 'warning',
  not_applies: 'neutral',
};

export function ApplicabilityChip({ applicability }: { applicability: Applicability }) {
  const t = useTranslations('applicability');
  return <MetaChip label={t(applicability)} tone={applicabilityTone[applicability]} />;
}

const riskTone: Record<RiskLevel, ChipTone> = {
  high: 'danger',
  medium: 'warning',
  low: 'neutral',
};

export function RiskChip({ risk }: { risk: RiskLevel }) {
  const t = useTranslations('risk');
  return <MetaChip label={t(risk)} tone={riskTone[risk]} />;
}

const verificationTone: Record<VerificationStatus, ChipTone> = {
  verified: 'accent',
  pending_review: 'warning',
  unverified: 'warning',
  stale: 'warning',
  deprecated: 'danger',
};

export function VerificationChip({
  status,
  labelPrefix,
}: {
  status: VerificationStatus;
  labelPrefix?: string;
}) {
  const t = useTranslations('verification');
  const label = labelPrefix ? `${labelPrefix} ${t(status)}` : t(status);
  return <MetaChip label={label} tone={verificationTone[status]} />;
}
