'use client';

import Image from 'next/image';
import Link from 'next/link';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import { useTranslations } from 'next-intl';

/** 视觉稿二级页顶栏：返回圆钮 + CM Logo + ChinaMate 字标 + Demo 标识。 */
export function VisualHeader({
  backHref,
  trailing,
}: {
  backHref: string;
  trailing?: string;
}) {
  const t = useTranslations('app');
  const tCommon = useTranslations('common');

  return (
    <Stack
      direction="row"
      spacing={1.25}
      alignItems="center"
      className="cm-visual-header"
      sx={{
        // 二级页没有全局顶栏，这里改成吸顶玻璃条：滚动时始终能找到返回键。
        position: 'sticky',
        top: { xs: 'env(safe-area-inset-top)', md: 30 },
        zIndex: 1100,
        mx: -2.5,
        px: 2.5,
        pt: 1,
        pb: 1.25,
        mb: 1.5,
        backgroundColor: 'rgba(243, 245, 240, 0.94)',
        backdropFilter: 'blur(14px)',
        WebkitBackdropFilter: 'blur(14px)',
        borderBottom: '1px solid rgba(22, 72, 62, 0.06)',
      }}
    >
      <IconButton
        component={Link}
        href={backHref}
        aria-label={tCommon('back')}
        sx={{
          width: 44,
          height: 44,
          backgroundColor: 'rgba(255,255,255,0.86)',
          border: '1px solid rgba(255,255,255,0.9)',
          boxShadow: '0 8px 20px rgba(22,72,62,0.10)',
        }}
      >
        <ArrowBackRoundedIcon fontSize="small" />
      </IconButton>
      <Box
        sx={{
          position: 'relative',
          width: 38,
          height: 38,
          borderRadius: '12px',
          overflow: 'hidden',
          backgroundColor: '#FFFFFF',
          border: '1px solid rgba(255,255,255,0.9)',
          boxShadow: '0 8px 20px rgba(22,72,62,0.12)',
          flexShrink: 0,
        }}
      >
        <Image src="/assets/cm-logo.png" alt={t('name')} fill sizes="38px" style={{ objectFit: 'contain' }} />
      </Box>
      <Typography sx={{ fontFamily: '"DM Sans", sans-serif', fontSize: '0.9375rem', fontWeight: 700 }}>
        {t('name')}
      </Typography>
      <Box sx={{ flex: 1 }} />
      {trailing ? (
        <Typography sx={{ color: '#16483E', fontSize: '0.8125rem', fontWeight: 700 }}>{trailing}</Typography>
      ) : null}
    </Stack>
  );
}
