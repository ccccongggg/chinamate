'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AppLocale } from '@/i18n/routing';

/** 引导草稿：只存「用户填过的原文」，刷新/失败都不丢。 */
export interface OnboardingDraft {
  step: number;
  ui_locale: AppLocale;
  nationality: string;
  current_city: string;
  study_level: string;
  target_city_id: string;
  target_school_id: string;
  arrival_date: string;
}

const STORAGE_KEY = 'cm.onboarding.draft.v1';

function emptyDraft(uiLocale: AppLocale): OnboardingDraft {
  return {
    step: 0,
    ui_locale: uiLocale,
    nationality: '',
    current_city: '',
    study_level: '',
    target_city_id: '',
    target_school_id: '',
    arrival_date: '',
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readDraft(uiLocale: AppLocale): OnboardingDraft {
  const fallback = emptyDraft(uiLocale);
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return fallback;
    const step = typeof parsed.step === 'number' && parsed.step >= 0 && parsed.step <= 2 ? parsed.step : 0;
    return {
      step,
      ui_locale: parsed.ui_locale === 'zh' ? 'zh' : parsed.ui_locale === 'en' ? 'en' : uiLocale,
      nationality: typeof parsed.nationality === 'string' ? parsed.nationality : '',
      current_city: typeof parsed.current_city === 'string' ? parsed.current_city : '',
      study_level: typeof parsed.study_level === 'string' ? parsed.study_level : '',
      target_city_id: typeof parsed.target_city_id === 'string' ? parsed.target_city_id : '',
      target_school_id: typeof parsed.target_school_id === 'string' ? parsed.target_school_id : '',
      arrival_date: typeof parsed.arrival_date === 'string' ? parsed.arrival_date : '',
    };
  } catch {
    return fallback;
  }
}

export interface OnboardingDraftApi {
  draft: OnboardingDraft;
  hydrated: boolean;
  setStep: (step: number) => void;
  update: <K extends keyof OnboardingDraft>(key: K, value: OnboardingDraft[K]) => void;
  reset: () => void;
}

/**
 * 草稿落在 localStorage：页面刷新、语言切换、提交失败都保留输入。
 * 读取放在 effect 里，避免 SSR/CSR 首帧不一致导致的 hydration 警告。
 */
export function useOnboardingDraft(uiLocale: AppLocale): OnboardingDraftApi {
  const [draft, setDraft] = useState<OnboardingDraft>(() => emptyDraft(uiLocale));
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setDraft(readDraft(uiLocale));
    setHydrated(true);
  }, [uiLocale]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
    } catch {
      // 隐私模式下写入失败：内存里仍然保留输入，不阻塞流程。
    }
  }, [draft, hydrated]);

  const update = useCallback(
    <K extends keyof OnboardingDraft>(key: K, value: OnboardingDraft[K]) => {
      setDraft((previous) => ({ ...previous, [key]: value }));
    },
    [],
  );

  const setStep = useCallback((step: number) => {
    setDraft((previous) => ({ ...previous, step }));
  }, []);

  const reset = useCallback(() => {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // 忽略
    }
    setDraft(emptyDraft(uiLocale));
  }, [uiLocale]);

  return useMemo(
    () => ({ draft, hydrated, setStep, update, reset }),
    [draft, hydrated, setStep, update, reset],
  );
}
