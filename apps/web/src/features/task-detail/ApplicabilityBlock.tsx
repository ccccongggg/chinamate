'use client';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Link from 'next/link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CheckCircleOutlineRoundedIcon from '@mui/icons-material/CheckCircleOutlineRounded';
import HelpOutlineRoundedIcon from '@mui/icons-material/HelpOutlineRounded';
import BlockRoundedIcon from '@mui/icons-material/BlockRounded';
import { useLocale, useTranslations } from 'next-intl';
import type { TaskDetail } from '@cm/contracts';
import { formatFieldName, humanizeReasonKey } from '@/lib/format';
import { localePath } from '@/i18n/routing';
import { colors } from '@/ui/theme';
import { ApplicabilityChip, MetaChip } from '@/ui/StatusChip';

const APPLICABILITY_ICON = {
  applies: <CheckCircleOutlineRoundedIcon fontSize="small" />,
  needs_confirmation: <HelpOutlineRoundedIcon fontSize="small" />,
  not_applies: <BlockRoundedIcon fontSize="small" />,
} as const;

/**
 * 适用性区块：必须解释「为什么出现 / 是否适用 / 缺什么信息」。
 * reason_key 只有翻译存在时才显示文案，否则降级为可读短语——不编造原因。
 */
export function ApplicabilityBlock({ task }: { task: TaskDetail }) {
  const t = useTranslations('taskDetail');
  const tReasons = useTranslations('reasons');
  const tApplicability = useTranslations('applicability');
  const tRisk = useTranslations('risk');
  const locale = useLocale();
  const appLocale = locale === 'zh' ? 'zh' : 'en';

  const missingFields = Array.from(
    new Set(
      task.applicability_explained
        .filter((item) => item.kind === 'missing_info')
        .flatMap((item) => item.missing_fields ?? []),
    ),
  );

  const reasonText = (reasonKey: string): string => {
    const shortKey = reasonKey.replace(/^reason\./, '');
    if (tReasons.has(shortKey)) return tReasons(shortKey);
    return humanizeReasonKey(reasonKey);
  };

  return (
    <section aria-labelledby="applicability-title">
      <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mb: 1 }}>
        <Typography variant="h4" component="h2" id="applicability-title">
          {t('applicabilityTitle')}
        </Typography>
      </Stack>

      <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ mb: 1.25 }}>
        <ApplicabilityChip applicability={task.applicability} />
        {task.risk_level ? <MetaChip label={tRisk(task.risk_level)} tone={task.risk_level === 'high' ? 'danger' : 'warning'} /> : null}
      </Stack>

      {task.applicability === 'needs_confirmation' ? (
        <Alert
          severity="warning"
          icon={APPLICABILITY_ICON.needs_confirmation}
          sx={{ mb: 1.25, backgroundColor: colors.amberSoft, color: '#6B4A18' }}
        >
          <Typography variant="body2" sx={{ fontWeight: 500 }}>
            {tApplicability('needs_confirmation')}
          </Typography>
          {missingFields.length > 0 ? (
            <Typography variant="caption">
              {t('applicabilityMissing', {
                fields: missingFields.map(formatFieldName).join(', '),
              })}
            </Typography>
          ) : null}
        </Alert>
      ) : null}

      {task.applicability_explained.length > 0 ? (
        <Stack component="ul" spacing={1} sx={{ listStyle: 'none', m: 0, p: 0 }}>
          {task.applicability_explained.map((reason) => {
            const showProfileAction = reason.action === 'complete_profile';
            const showSourcesAction = reason.action === 'view_sources';
            return (
              <Box
                component="li"
                key={`${reason.reason_key}-${reason.field ?? ''}`}
                sx={{
                  border: `1px solid ${colors.border}`,
                  borderRadius: 2,
                  backgroundColor: colors.surface,
                  p: 1.5,
                }}
              >
                <Typography variant="body2" sx={{ color: colors.ink }}>
                  {reasonText(reason.reason_key)}
                </Typography>
                {reason.missing_fields && reason.missing_fields.length > 0 ? (
                  <Typography variant="caption" sx={{ color: colors.muted, display: 'block', mt: 0.25 }}>
                    {t('applicabilityMissing', {
                      fields: reason.missing_fields.map(formatFieldName).join(', '),
                    })}
                  </Typography>
                ) : null}
                {showProfileAction || showSourcesAction ? (
                  <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
                    {showProfileAction ? (
                      <Button
                        component={Link}
                        href={localePath(
                          appLocale,
                          `/profile?from=${encodeURIComponent(`/${appLocale}/tasks/${task.id}`)}`,
                        )}
                        size="small"
                        variant="outlined"
                      >
                        {t('actionCompleteProfile')}
                      </Button>
                    ) : null}
                    {showSourcesAction ? (
                      <Button component="a" href="#sources" size="small" variant="text">
                        {t('actionViewSources')}
                      </Button>
                    ) : null}
                  </Stack>
                ) : null}
              </Box>
            );
          })}
        </Stack>
      ) : null}
    </section>
  );
}
