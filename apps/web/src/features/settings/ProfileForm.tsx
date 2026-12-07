'use client';

import { useEffect, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import MenuItem from '@mui/material/MenuItem';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useLocale, useTranslations } from 'next-intl';
import type { ProfilePatch } from '@cm/contracts';
import { ApiClientError, isNotFound } from '@/lib/fetcher';
import { useConfig, useProfile, useUpdateProfile } from '@/lib/hooks';
import { ACCOMMODATION_STATUSES, STUDY_LEVELS, VISA_STATUSES } from '@/lib/profile-options';
import { EmptyState } from '@/ui/EmptyState';
import { colors } from '@/ui/theme';

interface FormState {
  nationality: string;
  target_city_id: string;
  target_school_id: string;
  arrival_date: string;
  study_level: string;
  visa_status: string;
  accommodation_status: string;
}

const EMPTY_FORM: FormState = {
  nationality: '',
  target_city_id: '',
  target_school_id: '',
  arrival_date: '',
  study_level: '',
  visa_status: 'unknown',
  accommodation_status: 'unknown',
};

/** 档案编辑：抵达日期变更会触发计划重算，首页/列表随 query 失效同步。 */
export function ProfileForm({ onSaved }: { onSaved?: () => void } = {}) {
  const t = useTranslations('settings');
  const tCommon = useTranslations('common');
  const tStudy = useTranslations('onboarding.studyLevels');
  const locale = useLocale();
  const appLocale = locale === 'zh' ? 'zh' : 'en';

  const profileQuery = useProfile();
  const configQuery = useConfig();
  const updateProfile = useUpdateProfile();

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saved, setSaved] = useState(false);
  const [errorKind, setErrorKind] = useState<'generic' | 'conflict' | null>(null);
  const syncedVersion = useRef<number | null>(null);

  const data = profileQuery.data;

  useEffect(() => {
    if (!data) return;
    const version = data.profile.row_version ?? null;
    if (syncedVersion.current === version) return;
    syncedVersion.current = version;
    setForm({
      nationality: data.profile.nationality ?? '',
      target_city_id: data.profile.target_city_id ?? '',
      target_school_id: data.profile.target_school_id ?? '',
      arrival_date: data.profile.arrival_date ?? '',
      study_level: data.profile.study_level ?? '',
      visa_status: data.profile.visa_status ?? 'unknown',
      accommodation_status: data.profile.accommodation_status ?? 'unknown',
    });
  }, [data]);

  const cities = (configQuery.data?.cities ?? []).filter((city) => city.is_active);
  const schools = (configQuery.data?.schools ?? []).filter(
    (school) => school.is_active && (!form.target_city_id || school.city_id === form.target_city_id),
  );

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setSaved(false);
    setForm((previous) => ({ ...previous, [key]: value }));
  };

  const save = () => {
    if (!data) return;
    const profile = data.profile;
    const patch: ProfilePatch = { expected_version: profile.row_version };

    const nationality = form.nationality.trim();
    if (nationality && nationality !== (profile.nationality ?? '')) patch.nationality = nationality;
    if (form.target_city_id !== (profile.target_city_id ?? '')) {
      patch.target_city_id = form.target_city_id || null;
    }
    if (form.target_school_id !== (profile.target_school_id ?? '')) {
      patch.target_school_id = form.target_school_id || null;
    }
    if (form.arrival_date !== (profile.arrival_date ?? '')) {
      patch.arrival_date = form.arrival_date || null;
    }
    if (form.study_level !== (profile.study_level ?? '')) {
      patch.study_level = form.study_level || null;
    }
    if (form.visa_status !== (profile.visa_status ?? 'unknown')) {
      patch.visa_status = form.visa_status as NonNullable<ProfilePatch['visa_status']>;
    }
    if (form.accommodation_status !== (profile.accommodation_status ?? 'unknown')) {
      patch.accommodation_status =
        form.accommodation_status as NonNullable<ProfilePatch['accommodation_status']>;
    }

    setErrorKind(null);

    const onlyVersion = Object.keys(patch).filter((key) => key !== 'expected_version').length === 0;
    if (onlyVersion) {
      setSaved(true);
      onSaved?.();
      return;
    }

    updateProfile.mutate(patch, {
      onSuccess: () => {
        setSaved(true);
        onSaved?.();
      },
      onError: (error) => {
        if (error instanceof ApiClientError && error.code === 'CONFLICT') {
          setErrorKind('conflict');
          void profileQuery.refetch();
          return;
        }
        setErrorKind('generic');
      },
    });
  };

  if (profileQuery.isLoading) {
    return (
      <Stack spacing={1.5} aria-busy="true" aria-label={tCommon('loading')}>
        <Skeleton variant="rounded" height={56} />
        <Skeleton variant="rounded" height={56} />
        <Skeleton variant="rounded" height={56} />
      </Stack>
    );
  }

  if (profileQuery.isError && isNotFound(profileQuery.error)) {
    return <EmptyState title={t('noProfileTitle')} description={t('noProfileBody')} />;
  }

  if (profileQuery.isError) {
    return (
      <EmptyState
        tone="error"
        title={tCommon('errorTitle')}
        description={tCommon('offlineBody')}
        actionLabel={tCommon('retry')}
        onAction={() => void profileQuery.refetch()}
      />
    );
  }

  return (
    <Stack spacing={2}>
      <TextField
        fullWidth
        label={t('nationality')}
        value={form.nationality}
        onChange={(event) => update('nationality', event.target.value)}
        inputProps={{ maxLength: 64, autoComplete: 'country-name' }}
      />

      <TextField
        select
        fullWidth
        label={t('city')}
        value={form.target_city_id}
        onChange={(event) => {
          update('target_city_id', event.target.value);
          update('target_school_id', '');
        }}
        disabled={cities.length === 0}
        helperText={cities.length === 0 ? t('cityUnavailable') : ' '}
      >
        <MenuItem value="">{t('selectCity')}</MenuItem>
        {cities.map((city) => (
          <MenuItem key={city.id} value={city.id}>
            {appLocale === 'zh' ? city.name_zh : city.name_en}
          </MenuItem>
        ))}
      </TextField>

      <TextField
        select
        fullWidth
        label={t('school')}
        value={form.target_school_id}
        onChange={(event) => update('target_school_id', event.target.value)}
        disabled={schools.length === 0}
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
        label={t('arrivalDate')}
        value={form.arrival_date}
        onChange={(event) => update('arrival_date', event.target.value)}
        InputLabelProps={{ shrink: true }}
      />

      <TextField
        select
        fullWidth
        label={t('studyLevel')}
        value={form.study_level}
        onChange={(event) => update('study_level', event.target.value)}
      >
        <MenuItem value="">{tCommon('none')}</MenuItem>
        {STUDY_LEVELS.map((level) => (
          <MenuItem key={level} value={level}>
            {tStudy(level)}
          </MenuItem>
        ))}
      </TextField>

      <TextField
        select
        fullWidth
        label={t('visaStatus')}
        value={form.visa_status}
        onChange={(event) => update('visa_status', event.target.value)}
      >
        {VISA_STATUSES.map((status) => (
          <MenuItem key={status} value={status}>
            {status === 'unknown'
              ? t('visaUnknown')
              : status === 'none'
                ? t('visaNone')
                : status === 'applying'
                  ? t('visaApplying')
                  : status === 'applied'
                    ? t('visaApplied')
                    : status === 'approved'
                      ? t('visaApproved')
                      : t('visaRejected')}
          </MenuItem>
        ))}
      </TextField>

      <TextField
        select
        fullWidth
        label={t('accommodationStatus')}
        value={form.accommodation_status}
        onChange={(event) => update('accommodation_status', event.target.value)}
      >
        {ACCOMMODATION_STATUSES.map((status) => (
          <MenuItem key={status} value={status}>
            {status === 'unknown'
              ? t('accommodationUnknown')
              : status === 'none'
                ? t('accommodationNone')
                : t('accommodationSecured')}
          </MenuItem>
        ))}
      </TextField>

      {errorKind === 'conflict' ? <Alert severity="info">{t('versionConflict')}</Alert> : null}
      {errorKind === 'generic' ? <Alert severity="error">{t('saveError')}</Alert> : null}

      <Stack direction="row" spacing={1} alignItems="center">
        <Button variant="contained" onClick={save} disabled={updateProfile.isPending}>
          {updateProfile.isPending ? tCommon('saving') : tCommon('save')}
        </Button>
        {saved ? (
          <Typography variant="caption" sx={{ color: colors.celadon }}>
            {tCommon('saved')}
          </Typography>
        ) : null}
        <Box sx={{ flex: 1 }} />
        <Typography variant="caption" sx={{ color: colors.muted }}>
          {t('profileBody')}
        </Typography>
      </Stack>
    </Stack>
  );
}
