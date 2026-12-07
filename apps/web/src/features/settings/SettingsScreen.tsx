'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import MenuItem from '@mui/material/MenuItem';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useDeleteProfile, useProfile, useUpdateProfile } from '@/lib/hooks';
import { localePath } from '@/i18n/routing';
import type { AppLocale } from '@/i18n/routing';
import { colors } from '@/ui/theme';
import { VisualHeader } from '@/ui/VisualHeader';
import { ReminderPreferences } from './ReminderPreferences';

function Section({
  title,
  body,
  children,
}: {
  title: string;
  body?: string;
  children: ReactNode;
}) {
  return (
    <Card variant="outlined" sx={{ backgroundColor: colors.surface }}>
      <CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }}>
        <Typography variant="h3" component="h2" sx={{ mb: body ? 0.5 : 2 }}>
          {title}
        </Typography>
        {body ? (
          <Typography variant="body2" sx={{ color: colors.muted, mb: 2 }}>
            {body}
          </Typography>
        ) : null}
        {children}
      </CardContent>
    </Card>
  );
}

/** 设置页（冻结稿画面 10）：只承载语言、提醒与数据；档案编辑已拆到 `/profile`。 */
export function SettingsScreen() {
  const t = useTranslations('settings');
  const tCommon = useTranslations('common');
  const tLanguage = useTranslations('onboarding');
  const locale = useLocale();
  const appLocale: AppLocale = locale === 'zh' ? 'zh' : 'en';
  const router = useRouter();
  const pathname = usePathname() ?? `/${appLocale}/settings`;

  const profileQuery = useProfile();
  const updateProfile = useUpdateProfile();
  const deleteProfile = useDeleteProfile();

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteMessage, setDeleteMessage] = useState<'done' | 'error' | null>(null);

  const profile = profileQuery.data?.profile;
  const uiLocale = profile?.ui_locale ?? appLocale;
  const aiLocale = profile?.ai_locale ?? appLocale;

  const changeLanguage = (field: 'ui_locale' | 'ai_locale', next: AppLocale) => {
    if (!profile) return;
    updateProfile.mutate(
      { [field]: next, expected_version: profile.row_version },
      {
        onSuccess: () => {
          if (field !== 'ui_locale' || next === appLocale) return;
          const rest = pathname.split('/').slice(2).join('/');
          router.push(localePath(next, `/${rest}`));
        },
      },
    );
  };

  const confirmDelete = () => {
    deleteProfile.mutate(undefined, {
      onSuccess: () => {
        setDeleteOpen(false);
        setDeleteMessage('done');
      },
      onError: () => {
        setDeleteOpen(false);
        setDeleteMessage('error');
      },
    });
  };

  return (
    <Stack spacing={2} className="cm-page-me">
      <VisualHeader backHref={localePath(appLocale, '/me')} />
      <header>
        <Typography variant="h1" component="h1">
          {t('title')}
        </Typography>
        <Typography variant="body2" sx={{ color: colors.muted, mt: 0.5 }}>
          {t('subtitle')}
        </Typography>
      </header>

      <Section title={t('languageTitle')} body={t('languageBody')}>
        {profileQuery.isLoading ? (
          <Skeleton variant="rounded" height={112} />
        ) : (
          <Stack spacing={2}>
            <TextField
              select
              fullWidth
              label={t('uiLanguage')}
              value={uiLocale}
              helperText={t('uiLanguageHelp')}
              onChange={(event) => changeLanguage('ui_locale', event.target.value === 'zh' ? 'zh' : 'en')}
              disabled={!profile || updateProfile.isPending}
            >
              <MenuItem value="en">{tLanguage('english')}</MenuItem>
              <MenuItem value="zh">{tLanguage('chinese')}</MenuItem>
            </TextField>
            <TextField
              select
              fullWidth
              label={t('aiLanguage')}
              value={aiLocale}
              helperText={t('aiLanguageHelp')}
              onChange={(event) => changeLanguage('ai_locale', event.target.value === 'zh' ? 'zh' : 'en')}
              disabled={!profile || updateProfile.isPending}
            >
              <MenuItem value="en">{tLanguage('english')}</MenuItem>
              <MenuItem value="zh">{tLanguage('chinese')}</MenuItem>
            </TextField>
            {updateProfile.isError ? <Alert severity="error">{t('saveError')}</Alert> : null}
          </Stack>
        )}
      </Section>

      <Section title={t('remindersTitle')} body={t('remindersBody')}>
        <ReminderPreferences />
      </Section>

      <Section title={t('privacyTitle')} body={t('privacyBody')}>
        <Stack spacing={1.5}>
          <Box>
            <Button variant="outlined" disabled>
              {t('exportData')}
            </Button>
            <Typography variant="caption" sx={{ color: colors.muted, display: 'block', mt: 0.5 }}>
              {t('exportUnavailable')}
            </Typography>
          </Box>

          <Box>
            <Button color="error" variant="outlined" onClick={() => setDeleteOpen(true)} disabled={!profile}>
              {t('deleteData')}
            </Button>
            {deleteMessage === 'done' ? (
              <Typography variant="caption" sx={{ color: colors.celadon, display: 'block', mt: 0.5 }}>
                {t('deleteDone')}
              </Typography>
            ) : null}
            {deleteMessage === 'error' ? (
              <Typography variant="caption" sx={{ color: colors.danger, display: 'block', mt: 0.5 }}>
                {t('deleteError')}
              </Typography>
            ) : null}
          </Box>
        </Stack>
        <Typography variant="caption" sx={{ color: colors.muted, display: 'block', mt: 1.5 }}>
          {t('futureNote')}
        </Typography>
      </Section>

      <Stack direction="row" justifyContent="center" sx={{ pb: 1 }}>
        <Button variant="text" onClick={() => router.push(localePath(appLocale, '/onboarding'))}>
          {t('goToSetup')}
        </Button>
      </Stack>

      <Dialog open={deleteOpen} onClose={() => setDeleteOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>{t('deleteConfirmTitle')}</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ fontSize: '0.875rem' }}>{t('deleteConfirmBody')}</DialogContentText>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button variant="text" onClick={() => setDeleteOpen(false)}>
            {tCommon('cancel')}
          </Button>
          <Button color="error" variant="contained" onClick={confirmDelete} disabled={deleteProfile.isPending}>
            {t('deleteData')}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
