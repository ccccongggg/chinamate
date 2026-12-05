'use client';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Alert from '@mui/material/Alert';
import { useLocale, useTranslations } from 'next-intl';
import type { Citation, RiskLevel, TaskSource, VerificationStatus } from '@cm/contracts';
import { formatDate } from '@/lib/format';
import type { AppLocale } from '@/i18n/routing';
import { MetaChip, VerificationChip } from './StatusChip';
import { colors } from './theme';

interface SourceLike {
  source_id: string;
  title: string;
  url: string;
  publisher: string;
  last_verified_at: string | null;
  verification_status: VerificationStatus;
  verified_by?: string | null;
  risk_level?: RiskLevel;
  applies_to_you?: boolean;
  scope_note?: string | null;
  quote?: string;
  n?: number;
}

function toSourceLike(source: TaskSource | Citation): SourceLike {
  return {
    source_id: source.source_id,
    title: source.title,
    url: source.url,
    publisher: source.publisher,
    last_verified_at: source.last_verified_at,
    verification_status: source.verification_status,
    verified_by: 'verified_by' in source ? source.verified_by : undefined,
    risk_level: 'risk_level' in source ? source.risk_level : undefined,
    applies_to_you: 'applies_to_you' in source ? source.applies_to_you : undefined,
    scope_note: 'scope_note' in source ? source.scope_note : undefined,
    quote: source.quote,
    n: 'n' in source ? source.n : undefined,
  };
}

/**
 * 官方来源卡：publisher + 核验状态 + 最后核验日期 + 适用范围。
 *
 * 铁律：`verification_status !== 'verified'` 时必须显式提示「待确认」，
 * 不允许把未核验内容当作确定事实展示（PRD 10.4）。
 */
export function SourceCard({ source }: { source: TaskSource | Citation }) {
  const t = useTranslations('verification');
  const tRisk = useTranslations('risk');
  const tApplicability = useTranslations('applicability');
  const locale = useLocale();
  const appLocale: AppLocale = locale === 'zh' ? 'zh' : 'en';
  const data = toSourceLike(source);

  const notice =
    data.verification_status === 'unverified' || data.verification_status === 'pending_review'
      ? t('unverifiedNotice')
      : data.verification_status === 'stale'
        ? t('staleNotice', { date: formatDate(data.last_verified_at, appLocale) })
        : data.verification_status === 'deprecated'
          ? t('deprecatedNotice')
          : null;

  return (
    <Card variant="outlined" sx={{ borderColor: colors.border, backgroundColor: colors.surface }}>
      <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
        <Stack spacing={1}>
          <Stack direction="row" spacing={1} alignItems="flex-start">
            {typeof data.n === 'number' ? (
              <Box
                sx={{
                  flex: '0 0 auto',
                  width: 22,
                  height: 22,
                  borderRadius: '50%',
                  backgroundColor: colors.celadonSoft,
                  color: colors.celadon,
                  fontSize: 12,
                  fontWeight: 600,
                  display: 'grid',
                  placeItems: 'center',
                }}
                aria-hidden
              >
                {data.n}
              </Box>
            ) : null}
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Link
                href={data.url}
                target="_blank"
                rel="noopener noreferrer"
                underline="hover"
                sx={{ color: colors.ink, fontWeight: 600, fontSize: '0.9375rem', lineHeight: 1.4 }}
              >
                {data.title}
              </Link>
              <Typography variant="caption" component="p" sx={{ color: colors.muted, mt: 0.25 }}>
                {data.publisher}
              </Typography>
            </Box>
          </Stack>

          <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" alignItems="center">
            <VerificationChip status={data.verification_status} />
            {data.verified_by === 'demo-seed' ? <MetaChip label={t('demoBadge')} /> : null}
            {data.risk_level === 'high' ? <MetaChip label={tRisk('high')} tone="danger" /> : null}
            {data.applies_to_you === false ? <MetaChip label={tApplicability('not_applies')} /> : null}
          </Stack>

          <Typography variant="caption" sx={{ color: colors.muted }}>
            {data.last_verified_at
              ? t('verifiedOn', { date: formatDate(data.last_verified_at, appLocale) })
              : t('neverVerified')}
          </Typography>

          {data.verified_by === 'demo-seed' ? (
            <Typography variant="caption" sx={{ color: colors.muted }}>
              {t('demoNote')}
            </Typography>
          ) : null}

          {data.scope_note ? (
            <Typography variant="caption" sx={{ color: colors.muted }}>
              {data.scope_note}
            </Typography>
          ) : null}

          {data.quote ? (
            <Box
              component="blockquote"
              sx={{
                m: 0,
                pl: 1.5,
                borderLeft: `3px solid ${colors.border}`,
                color: colors.muted,
                fontSize: '0.8125rem',
                lineHeight: 1.6,
              }}
            >
              {data.quote}
            </Box>
          ) : null}

          {notice ? (
            <Alert severity="warning" icon={false} sx={{ py: 0.5, px: 1.25, fontSize: '0.8125rem' }}>
              {notice}
            </Alert>
          ) : null}
        </Stack>
      </CardContent>
    </Card>
  );
}
