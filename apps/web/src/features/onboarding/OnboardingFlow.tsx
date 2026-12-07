'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import LinearProgress from '@mui/material/LinearProgress';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import type { ProfilePatch } from '@cm/contracts';
import { useConfig, useGeneratePlan, useUpdateProfile } from '@/lib/hooks';
import { STUDY_LEVELS } from '@/lib/profile-options';
import { localePath } from '@/i18n/routing';
import type { AppLocale } from '@/i18n/routing';
import { colors } from '@/ui/theme';
import { useOnboardingDraft } from './useOnboardingDraft';

const TOTAL_STEPS = 3;

/** 渐进式引导：3 步，每步可跳过，草稿本地留存，提交失败保留输入可重试。 */
export function OnboardingFlow() {
  const t = useTranslations('onboarding');
  const tCommon = useTranslations('common');
  const tStudy = useTranslations('onboarding.studyLevels');
  const locale = useLocale();
  const appLocale: AppLocale = locale === 'zh' ? 'zh' : 'en';
  const router = useRouter();

  const { draft, hydrated, setStep, update, reset } = useOnboardingDraft(appLocale);
  const configQuery = useConfig();
  const updateProfile = useUpdateProfile();
  const generatePlan = useGeneratePlan();

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(false);

  const cities = useMemo(
    () => (configQuery.data?.cities ?? []).filter((city) => city.is_active),
    [configQuery.data],
  );
  const schools = useMemo(() => {
    const all = (configQuery.data?.schools ?? []).filter((school) => school.is_active);
    if (!draft.target_city_id) return all;
    return all.filter((school) => school.city_id === draft.target_city_id);
  }, [configQuery.data, draft.target_city_id]);

  const step = Math.min(Math.max(draft.step, 0), TOTAL_STEPS - 1);
  const draftHasContent =
    draft.nationality.trim().length > 0 ||
    draft.current_city.trim().length > 0 ||
    draft.study_level.length > 0 ||
    draft.target_city_id.length > 0 ||
    draft.target_school_id.length > 0 ||
    draft.arrival_date.length > 0;

  const buildPatch = (): ProfilePatch => {
    const patch: ProfilePatch = { onboarding_stage: TOTAL_STEPS };
    patch.ui_locale = draft.ui_locale;
    patch.ai_locale = draft.ui_locale;
    if (draft.nationality.trim()) patch.nationality = draft.nationality.trim();
    if (draft.current_city.trim()) patch.current_city = draft.current_city.trim();
    if (draft.study_level) patch.study_level = draft.study_level;
    if (draft.target_city_id) patch.target_city_id = draft.target_city_id;
    if (draft.target_school_id) patch.target_school_id = draft.target_school_id;
    if (draft.arrival_date) patch.arrival_date = draft.arrival_date;
    return patch;
  };

  const finish = async () => {
    setSubmitting(true);
    setSubmitError(false);
    const patch = buildPatch();
    try {
      await updateProfile.mutateAsync(patch);
      // 有计划锚点才生成；失败不影响进入首页（首页会显示 plan_failed 并提供重试）。
      if (patch.arrival_date) {
        try {
          await generatePlan.mutateAsync({ force: false, reason: 'initial' });
        } catch {
          // 由首页空态承接，不吞掉用户已保存的档案。
        }
      }
      reset();
      router.push(localePath(patch.ui_locale ?? appLocale, '/home'));
    } catch {
      setSubmitError(true);
    } finally {
      setSubmitting(false);
    }
  };

  const goNext = () => {
    if (step >= TOTAL_STEPS - 1) {
      void finish();
      return;
    }
    setStep(step + 1);
  };

  return (
    <Stack spacing={2.5} className="cm-page-home">
      <header>
        <Typography className="cm-eyebrow" sx={{ display: 'block', mb: 1 }}>
          {t('eyebrow')}
        </Typography>
        <Typography variant="h1" component="h1" sx={{ mb: 1.25 }}>
          {t('title')}
        </Typography>
        <Typography variant="body2" sx={{ color: colors.muted, maxWidth: '34ch' }}>
          {t('intro')}
        </Typography>
      </header>

      <Box>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.75 }}>
          <Typography className="cm-eyebrow" sx={{ fontSize: '0.625rem' }}>
            {t('stepOf', { current: step + 1, total: TOTAL_STEPS })}
          </Typography>
          {hydrated && draftHasContent ? (
            <Typography variant="caption" sx={{ color: colors.celadon, fontWeight: 600 }}>
              {t('draftSaved')}
            </Typography>
          ) : null}
        </Stack>
        <LinearProgress
          variant="determinate"
          value={((step + 1) / TOTAL_STEPS) * 100}
          sx={{
            height: 8,
            borderRadius: 999,
            backgroundColor: 'rgba(255,255,255,0.72)',
            boxShadow: 'inset 0 1px 2px rgba(22,72,62,0.08)',
            '& .MuiLinearProgress-bar': { borderRadius: 999, backgroundColor: colors.celadon },
          }}
        />
      </Box>

      <Card>
        <CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }}>
          {step === 0 ? (
            <Stack spacing={2}>
              <Box>
                <Typography variant="h3" component="h2">
                  {t('stepLanguageTitle')}
                </Typography>
                <Typography variant="body2" sx={{ color: colors.muted, mt: 0.5 }}>
                  {t('stepLanguageBody')}
                </Typography>
              </Box>
              <TextField
                select
                fullWidth
                label={t('uiLanguage')}
                value={draft.ui_locale}
                onChange={(event) => update('ui_locale', event.target.value === 'zh' ? 'zh' : 'en')}
              >
                <MenuItem value="en">{t('english')}</MenuItem>
                <MenuItem value="zh">{t('chinese')}</MenuItem>
              </TextField>
            </Stack>
          ) : null}

          {step === 1 ? (
            <Stack spacing={2}>
              <Box>
                <Typography variant="h3" component="h2">
                  {t('stepOriginTitle')}
                </Typography>
                <Typography variant="body2" sx={{ color: colors.muted, mt: 0.5 }}>
                  {t('stepOriginBody')}
                </Typography>
              </Box>
              <TextField
                fullWidth
                label={t('nationality')}
                placeholder={t('nationalityPlaceholder')}
                value={draft.nationality}
                onChange={(event) => update('nationality', event.target.value)}
                inputProps={{ maxLength: 64, autoComplete: 'country-name' }}
              />
              <TextField
                fullWidth
                label={`${t('currentCity')} (${tCommon('optional')})`}
                placeholder={t('currentCityPlaceholder')}
                value={draft.current_city}
                onChange={(event) => update('current_city', event.target.value)}
                inputProps={{ maxLength: 128 }}
              />
              <TextField
                select
                fullWidth
                label={`${t('studyLevel')} (${tCommon('optional')})`}
                value={draft.study_level}
                onChange={(event) => update('study_level', event.target.value)}
              >
                {STUDY_LEVELS.map((level) => (
                  <MenuItem key={level} value={level}>
                    {tStudy(level)}
                  </MenuItem>
                ))}
                <MenuItem value="">{tStudy('preferNotSay')}</MenuItem>
              </TextField>
            </Stack>
          ) : null}

          {step === 2 ? (
            <Stack spacing={2}>
              <Box>
                <Typography variant="h3" component="h2">
                  {t('stepPlanTitle')}
                </Typography>
                <Typography variant="body2" sx={{ color: colors.muted, mt: 0.5 }}>
                  {t('stepPlanBody')}
                </Typography>
              </Box>

              {configQuery.isError ? (
                <Alert
                  severity="warning"
                  action={
                    <Button color="inherit" size="small" onClick={() => void configQuery.refetch()}>
                      {tCommon('retry')}
                    </Button>
                  }
                >
                  {t('cityUnavailable')}
                </Alert>
              ) : null}

              <TextField
                select
                fullWidth
                label={`${t('city')} (${tCommon('optional')})`}
                value={draft.target_city_id}
                onChange={(event) => update('target_city_id', event.target.value)}
                disabled={cities.length === 0}
                helperText={
                  configQuery.isLoading
                    ? tCommon('loading')
                    : cities.length === 0
                      ? t('cityUnavailable')
                      : ' '
                }
              >
                <MenuItem value="">{t('cityPlaceholder')}</MenuItem>
                {cities.map((city) => (
                  <MenuItem key={city.id} value={city.id}>
                    {appLocale === 'zh' ? city.name_zh : city.name_en}
                  </MenuItem>
                ))}
              </TextField>

              <TextField
                select
                fullWidth
                label={`${t('school')} (${tCommon('optional')})`}
                value={draft.target_school_id}
                onChange={(event) => update('target_school_id', event.target.value)}
                disabled={schools.length === 0}
                helperText={schools.length === 0 ? t('schoolUnavailable') : ' '}
              >
                <MenuItem value="">{t('anySchool')}</MenuItem>
                {schools.map((school) => (
                  <MenuItem key={school.id} value={school.id}>
                    {appLocale === 'zh' ? school.name_zh : school.name_en}
                  </MenuItem>
                ))}
              </TextField>

              <TextField
                fullWidth
                type="date"
                label={`${t('arrivalDate')} (${tCommon('optional')})`}
                value={draft.arrival_date}
                onChange={(event) => update('arrival_date', event.target.value)}
                InputLabelProps={{ shrink: true }}
                helperText={t('arrivalDateHelp')}
              />
            </Stack>
          ) : null}
        </CardContent>
      </Card>

      {submitError ? (
        <Alert severity="error">
          {t('submitError')}
          <Button color="inherit" size="small" onClick={() => void finish()} sx={{ ml: 1 }}>
            {t('retry')}
          </Button>
        </Alert>
      ) : null}

      <Stack direction="row" spacing={1} alignItems="center">
        <Button
          variant="text"
          onClick={() => setStep(Math.max(0, step - 1))}
          disabled={step === 0 || submitting}
          startIcon={<ArrowBackRoundedIcon fontSize="small" />}
        >
          {tCommon('back')}
        </Button>
        <Box sx={{ flex: 1 }} />
        {step < TOTAL_STEPS - 1 ? (
          <Button variant="text" onClick={goNext} disabled={submitting}>
            {tCommon('skip')}
          </Button>
        ) : null}
        <Button variant="contained" onClick={goNext} disabled={submitting}>
          {step === TOTAL_STEPS - 1 ? tCommon('finish') : tCommon('next')}
        </Button>
      </Stack>

      <Button
        variant="text"
        onClick={() => router.push(localePath(appLocale, '/home'))}
        disabled={submitting}
        sx={{ alignSelf: 'center', color: colors.muted }}
      >
        {t('skipAll')}
      </Button>
    </Stack>
  );
}
