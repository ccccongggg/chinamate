'use client';

import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import FormControlLabel from '@mui/material/FormControlLabel';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import type { NotificationSettings, ReminderFrequency } from '@cm/contracts';
import { useSaveNotificationSettings } from '@/lib/hooks';
import { getPushSupport, requestPushPermission, subscribeToPush } from '@/lib/push';
import type { PushSupport } from '@/lib/push';
import { colors } from '@/ui/theme';

const FREQUENCIES: ReminderFrequency[] = ['low', 'normal', 'high'];
const MAX_PER_DAY = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/**
 * 提醒偏好：推送开关必须反映浏览器真实能力。
 * 不支持 / 被拦截 / 未配置 VAPID 都不会显示成「已开启」。
 */
export function ReminderPreferences() {
  const t = useTranslations('settings');
  const tCommon = useTranslations('common');
  const saveSettings = useSaveNotificationSettings();

  const [frequency, setFrequency] = useState<ReminderFrequency>('normal');
  const [quietEnabled, setQuietEnabled] = useState(false);
  const [quietStart, setQuietStart] = useState('22:00');
  const [quietEnd, setQuietEnd] = useState('08:00');
  const [maxPerDay, setMaxPerDay] = useState(3);
  const [digest, setDigest] = useState(true);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushSupport, setPushSupport] = useState<PushSupport>('unsupported');
  const [pushNote, setPushNote] = useState<string | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setPushSupport(getPushSupport());
  }, []);

  const pushStatusText =
    pushSupport === 'unsupported'
      ? t('pushNotSupported')
      : pushSupport === 'blocked'
        ? t('pushBlocked')
        : pushSupport === 'granted'
          ? t('pushGranted')
          : t('pushDefault');

  const handlePushToggle = async () => {
    if (pushEnabled) {
      setPushEnabled(false);
      setPushNote(null);
      return;
    }
    setPushBusy(true);
    setPushNote(null);
    try {
      if (pushSupport === 'default') {
        const next = await requestPushPermission();
        setPushSupport(next);
        if (next !== 'granted') {
          setPushNote(next === 'blocked' ? t('pushBlocked') : null);
          return;
        }
      }
      const result = await subscribeToPush();
      if (result.ok) {
        setPushEnabled(true);
        setPushSupport('granted');
        return;
      }
      if (result.reason === 'not_configured') {
        setPushNote(t('pushNotConfigured'));
        return;
      }
      if (result.reason === 'permission_denied') {
        setPushSupport(getPushSupport());
        setPushNote(t('pushBlocked'));
        return;
      }
      setPushNote(t('settingsSaveError'));
    } finally {
      setPushBusy(false);
    }
  };

  const save = () => {
    const settings: NotificationSettings = {
      push_enabled: pushEnabled,
      reminder_frequency: frequency,
      quiet_hours_start: quietEnabled ? quietStart : null,
      quiet_hours_end: quietEnabled ? quietEnd : null,
      max_per_day: maxPerDay,
      digest_enabled: digest,
      paused_until: null,
    };
    setSaved(false);
    saveSettings.mutate(settings, { onSuccess: () => setSaved(true) });
  };

  const pushDisabled = pushBusy || pushSupport === 'unsupported' || pushSupport === 'blocked';

  return (
    <Stack spacing={2}>
      <Box>
        <Typography variant="h6" component="h3">
          {t('pushStatus')}
        </Typography>
        <Typography variant="caption" sx={{ color: colors.muted, display: 'block' }}>
          {pushStatusText}
        </Typography>
      </Box>

      <FormControlLabel
        control={
          <Switch
            checked={pushEnabled}
            onChange={() => void handlePushToggle()}
            disabled={pushDisabled && !pushEnabled}
            inputProps={{ 'aria-label': t('enablePush') }}
          />
        }
        label={pushEnabled ? t('enablePush') : pushSupport === 'default' ? t('requestPush') : t('enablePush')}
        sx={{ minHeight: 44, m: 0 }}
      />

      {pushNote ? (
        <Alert severity="info" sx={{ backgroundColor: colors.celadonSoft, color: colors.celadon }}>
          {pushNote}
        </Alert>
      ) : null}

      <Typography variant="caption" sx={{ color: colors.muted }}>
        {t('pushInAppNote')}
      </Typography>

      <TextField
        select
        fullWidth
        label={t('frequency')}
        value={frequency}
        onChange={(event) => {
          const value = event.target.value;
          setFrequency(value === 'low' ? 'low' : value === 'high' ? 'high' : 'normal');
          setSaved(false);
        }}
      >
        {FREQUENCIES.map((item) => (
          <MenuItem key={item} value={item}>
            {item === 'low' ? t('frequencyLow') : item === 'high' ? t('frequencyHigh') : t('frequencyNormal')}
          </MenuItem>
        ))}
      </TextField>

      <FormControlLabel
        control={
          <Switch
            checked={quietEnabled}
            onChange={(event) => {
              setQuietEnabled(event.target.checked);
              setSaved(false);
            }}
            inputProps={{ 'aria-label': t('quietHours') }}
          />
        }
        label={t('quietHours')}
        sx={{ minHeight: 44, m: 0 }}
      />

      {quietEnabled ? (
        <Stack direction="row" spacing={1}>
          <TextField
            type="time"
            fullWidth
            label={t('quietStart')}
            value={quietStart}
            onChange={(event) => {
              setQuietStart(event.target.value);
              setSaved(false);
            }}
            InputLabelProps={{ shrink: true }}
          />
          <TextField
            type="time"
            fullWidth
            label={t('quietEnd')}
            value={quietEnd}
            onChange={(event) => {
              setQuietEnd(event.target.value);
              setSaved(false);
            }}
            InputLabelProps={{ shrink: true }}
          />
        </Stack>
      ) : null}

      <TextField
        select
        fullWidth
        label={t('maxPerDay')}
        value={maxPerDay}
        onChange={(event) => {
          setMaxPerDay(Number.parseInt(event.target.value, 10) || 3);
          setSaved(false);
        }}
      >
        {MAX_PER_DAY.map((count) => (
          <MenuItem key={count} value={count}>
            {count}
          </MenuItem>
        ))}
      </TextField>

      <Box>
        <FormControlLabel
          control={
            <Switch
              checked={digest}
              onChange={(event) => {
                setDigest(event.target.checked);
                setSaved(false);
              }}
              inputProps={{ 'aria-label': t('digest') }}
            />
          }
          label={t('digest')}
          sx={{ minHeight: 44, m: 0 }}
        />
        <Typography variant="caption" sx={{ color: colors.muted, display: 'block' }}>
          {t('digestBody')}
        </Typography>
      </Box>

      {saveSettings.isError ? <Alert severity="error">{t('settingsSaveError')}</Alert> : null}

      <Stack direction="row" spacing={1} alignItems="center">
        <Button variant="contained" onClick={save} disabled={saveSettings.isPending}>
          {saveSettings.isPending ? tCommon('saving') : tCommon('save')}
        </Button>
        {saved ? (
          <Typography variant="caption" sx={{ color: colors.celadon }}>
            {tCommon('saved')}
          </Typography>
        ) : null}
      </Stack>
    </Stack>
  );
}
