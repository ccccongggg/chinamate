'use client';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CloudOffRoundedIcon from '@mui/icons-material/CloudOffRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import ThumbUpOutlinedIcon from '@mui/icons-material/ThumbUpOutlined';
import { useTranslations } from 'next-intl';
import type { FallbackReason, FallbackResult } from '@/zhihu/fallback';
import { MetaChip } from '@/ui/StatusChip';
import { colors } from '@/ui/theme';

/** 降级原因 → i18n 键后缀（`zhihu.degradedReason*`）。 */
const REASON_KEY: Record<FallbackReason, string> = {
  network: 'degradedReasonNetwork',
  server: 'degradedReasonServer',
  rate_limit: 'degradedReasonRateLimit',
  timeout: 'degradedReasonTimeout',
};

/**
 * 降级结果卡：**一眼看得出这是降级**，不许和正常答案卡长得一样。
 *
 * 为什么单独做一张卡（而不是复用 `ZhihuAnswerCard` 加个徽标）：
 * 降级态给的是「标题 + 作者 + 赞同数 + 原文链接 + 一句摘要」——
 * 它**不是**答案，只是线索。如果外观接近正常答案卡，用户会以为助手已经
 * 正常作答了（「原来它早就会，只是没联网」），这比明确说「我查不到」更危险。
 * 所以这里的视觉语言是：琥珀色边框 + 云断开图标 + 「降级结果」徽标 +
 * 反复出现的「只有标题与摘要，不是完整回答」说明。
 *
 * 护栏不因降级而放松：高风险问题在降级态**同样**列出官方入口，
 * 并声明「社区经验不代表官方规定」。
 */
export function ZhihuDegradedCard({
  result,
  onRetry,
}: {
  result: FallbackResult;
  onRetry?: () => void;
}) {
  const t = useTranslations('zhihu');
  const hasHits = result.hits.length > 0;
  const highRisk = result.risk_level === 'high';

  return (
    <Card
      variant="outlined"
      data-testid="zhihu-degraded-card"
      sx={{
        backgroundColor: colors.surface,
        borderColor: colors.amber,
        borderWidth: 2,
        borderStyle: 'dashed',
      }}
    >
      <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
        <Stack spacing={1.5}>
          <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" alignItems="center">
            <MetaChip label={t('degradedBadge')} tone="warning" />
            <MetaChip label={t(`risk.${result.risk_level}`)} />
            <MetaChip label={t(REASON_KEY[result.reason])} />
          </Stack>

          <Stack direction="row" spacing={0.75} alignItems="flex-start">
            <CloudOffRoundedIcon sx={{ fontSize: 20, color: colors.amber, mt: 0.25 }} />
            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 700, color: colors.ink }}>
                {t('degradedTitle')}
              </Typography>
              <Typography variant="body2" sx={{ color: colors.muted, mt: 0.25 }}>
                {t('degradedBody')}
              </Typography>
            </Box>
          </Stack>

          {hasHits ? (
            <Box>
              <Typography variant="caption" sx={{ color: colors.muted, fontWeight: 600, display: 'block', mb: 0.75 }}>
                {t('degradedHitsTitle', { count: result.hits.length })}
              </Typography>
              <Stack spacing={1}>
                {result.hits.map((hit) => (
                  <Box
                    key={hit.doc_id}
                    data-testid="zhihu-degraded-hit"
                    sx={{
                      border: `1px solid ${colors.border}`,
                      borderRadius: '10px',
                      p: 1.25,
                      backgroundColor: colors.paper,
                    }}
                  >
                    <Stack spacing={0.5}>
                      <Box
                        component="a"
                        href={hit.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="zhihu-degraded-link"
                        sx={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 0.35,
                          fontSize: '0.875rem',
                          fontWeight: 600,
                          lineHeight: 1.45,
                          color: colors.zhihu,
                          textDecoration: 'none',
                          '&:hover': { textDecoration: 'underline' },
                        }}
                      >
                        {hit.title}
                        <OpenInNewRoundedIcon sx={{ fontSize: 14, flexShrink: 0 }} />
                      </Box>

                      <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" alignItems="center">
                        <Typography variant="caption" sx={{ color: colors.muted }}>
                          @{hit.author}
                        </Typography>
                        <Stack direction="row" spacing={0.25} alignItems="center">
                          <ThumbUpOutlinedIcon sx={{ fontSize: 13, color: colors.muted }} />
                          <Typography variant="caption" sx={{ color: colors.muted }}>
                            {t('degradedVoteup', { count: hit.voteup })}
                          </Typography>
                        </Stack>
                      </Stack>

                      <Typography variant="caption" sx={{ color: colors.ink, lineHeight: 1.6 }}>
                        {hit.excerpt}
                      </Typography>

                      {hit.matched_terms.length > 0 ? (
                        <Typography variant="caption" sx={{ color: colors.muted }}>
                          {t('degradedMatched', { terms: hit.matched_terms.join(' / ') })}
                        </Typography>
                      ) : null}
                    </Stack>
                  </Box>
                ))}
              </Stack>
            </Box>
          ) : (
            <Box
              sx={{
                border: `1px solid ${colors.border}`,
                borderRadius: '10px',
                p: 1.25,
                backgroundColor: colors.paper,
              }}
            >
              <Typography variant="body2" sx={{ color: colors.ink }}>
                {t('degradedEmpty')}
              </Typography>
              <Typography variant="caption" sx={{ color: colors.muted, display: 'block', mt: 0.25 }}>
                {t('degradedEmptyHint')}
              </Typography>
            </Box>
          )}

          {result.matched_terms.length > 0 ? (
            <Stack direction="row" spacing={0.5} useFlexGap flexWrap="wrap">
              {result.matched_terms.map((term) => (
                <Chip
                  key={term}
                  size="small"
                  label={term}
                  variant="outlined"
                  sx={{ height: 22, fontSize: '0.6875rem', color: colors.muted }}
                />
              ))}
            </Stack>
          ) : null}

          {/* 护栏不因降级而放松：高风险照样给官方入口 + 免责声明。 */}
          {highRisk || result.official_entry_points.length > 0 ? (
            <Box>
              <Typography variant="caption" sx={{ color: colors.muted, fontWeight: 600, display: 'block', mb: 0.5 }}>
                {t('degradedOfficialTitle')}
              </Typography>
              <Stack spacing={0.5}>
                {result.official_entry_points.map((entry) => (
                  <Box key={entry.url}>
                    <Box
                      component="a"
                      href={entry.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="zhihu-degraded-official-link"
                      sx={{
                        fontSize: '0.8125rem',
                        fontWeight: 600,
                        color: colors.celadon,
                        textDecoration: 'none',
                        '&:hover': { textDecoration: 'underline' },
                      }}
                    >
                      {entry.label}
                    </Box>
                    {entry.note ? (
                      <Typography variant="caption" sx={{ color: colors.muted, ml: 0.75 }}>
                        {entry.note}
                      </Typography>
                    ) : null}
                  </Box>
                ))}
              </Stack>
              <Typography variant="caption" sx={{ color: colors.amber, display: 'block', mt: 0.5 }}>
                {t('degradedDisclaimer')}
              </Typography>
            </Box>
          ) : null}

          {onRetry ? (
            <Stack direction="row">
              <Button
                size="small"
                variant="outlined"
                startIcon={<RefreshRoundedIcon fontSize="small" />}
                onClick={onRetry}
                data-testid="zhihu-degraded-retry"
                sx={{ borderColor: colors.amber, color: colors.ink }}
              >
                {t('degradedRetry')}
              </Button>
            </Stack>
          ) : null}
        </Stack>
      </CardContent>
    </Card>
  );
}
