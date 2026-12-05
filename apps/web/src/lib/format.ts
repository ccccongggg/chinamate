import type { AppLocale } from '@/i18n/routing';

/** 日期展示统一走 Intl，避免手拼字符串导致中英文混排。 */
export function formatDate(value: string | null | undefined, locale: AppLocale): string {
  if (!value) return '—';
  const date = new Date(value.length === 10 ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-GB', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function formatDateTime(value: string | null | undefined, locale: AppLocale): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-GB', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

/** 距今天数（按 UTC 日期语义，避免时区把「今天」算成明天）。 */
export function daysUntil(value: string | null | undefined, now: Date = new Date()): number | null {
  if (!value) return null;
  const target = new Date(value.length === 10 ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(target.getTime())) return null;
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const targetUtc = Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), target.getUTCDate());
  return Math.round((targetUtc - todayUtc) / 86_400_000);
}

/** 把 `reason.missing_field.study_level` 之类降级成人话（无翻译时的兜底）。 */
export function humanizeReasonKey(reasonKey: string): string {
  const tail = reasonKey.split('.').slice(-2).join(' ');
  const words = tail.replace(/[._]/g, ' ').trim();
  return words.length > 0 ? words.charAt(0).toUpperCase() + words.slice(1) : reasonKey;
}

export function formatFieldName(field: string): string {
  return field.replace(/[._]/g, ' ').trim();
}
