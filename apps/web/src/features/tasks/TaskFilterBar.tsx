'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { TaskCategory, TaskFacets, TaskStatus } from '@cm/contracts';
import { colors } from '@/ui/theme';

const STATUSES: TaskStatus[] = ['needs_confirmation', 'to_do', 'in_progress', 'completed', 'not_applicable'];
const CATEGORIES: TaskCategory[] = ['admin', 'travel', 'life', 'arrival', 'study'];
const PRIORITIES = ['high', 'medium', 'low'] as const;
const SORTS = ['priority', 'due', 'created'] as const;

export interface TaskFilterBarProps {
  facets?: TaskFacets;
}

/**
 * 筛选器把状态写进 URL searchParams：可分享、可后退、刷新不丢。
 * 任何筛选变化都用 `router.replace(..., {scroll:false})`，避免列表跳动。
 */
export function TaskFilterBar({ facets }: TaskFilterBarProps) {
  const t = useTranslations('tasks');
  const tCommon = useTranslations('common');
  const tStatus = useTranslations('status');
  const tCategory = useTranslations('category');
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const status = searchParams.get('status') ?? '';
  const category = searchParams.get('category') ?? '';
  const priority = searchParams.get('priority') ?? '';
  const sort = searchParams.get('sort') ?? 'priority';
  const includeExcluded = searchParams.get('excluded') === '1';
  const hasFilters = Boolean(status || category || priority || includeExcluded || sort !== 'priority');

  const apply = (updates: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(updates)) {
      if (!value) params.delete(key);
      else params.set(key, value);
    }
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  return (
    <Stack spacing={1.25}>
      <Box
        sx={{
          display: 'flex',
          gap: 0.75,
          overflowX: 'auto',
          pb: 0.5,
          mx: -0.25,
          px: 0.25,
          scrollbarWidth: 'none',
          '&::-webkit-scrollbar': { display: 'none' },
          // 右侧渐隐，提示「还能往右滑」，避免末位 chip 被硬切一半看起来像布局坏了。
          maskImage: 'linear-gradient(90deg, #000 0, #000 calc(100% - 22px), transparent 100%)',
          WebkitMaskImage: 'linear-gradient(90deg, #000 0, #000 calc(100% - 22px), transparent 100%)',
        }}
        role="group"
        aria-label={t('filterStatus')}
      >
        <Button
          size="small"
          variant={status ? 'outlined' : 'contained'}
          onClick={() => apply({ status: null })}
          aria-pressed={!status}
          sx={{ flex: '0 0 auto', borderRadius: 999, minHeight: 44 }}
        >
          {tCommon('all')}
        </Button>
        {STATUSES.map((item) => (
          <Button
            key={item}
            size="small"
            variant={status === item ? 'contained' : 'outlined'}
            onClick={() => apply({ status: status === item ? null : item })}
            aria-pressed={status === item}
            sx={{ flex: '0 0 auto', borderRadius: 999, minHeight: 44, whiteSpace: 'nowrap' }}
          >
            {tStatus(item)}
            {facets && typeof facets[item] === 'number' ? ` ${facets[item]}` : ''}
          </Button>
        ))}
      </Box>

      <Button
        size="small"
        variant="text"
        onClick={() => setAdvancedOpen((value) => !value)}
        aria-expanded={advancedOpen}
        sx={{ alignSelf: 'flex-start', px: 0.5 }}
      >
        {advancedOpen ? t('hideFilters') : t('moreFilters')}
      </Button>

      {advancedOpen ? (
        <Stack spacing={1.25}>
          <Stack direction="row" spacing={1}>
            <TextField
              select
              size="small"
              fullWidth
              label={t('filterCategory')}
              value={category}
              onChange={(event) => apply({ category: event.target.value || null })}
            >
              <MenuItem value="">{t('filterCategory')}</MenuItem>
              {CATEGORIES.map((item) => (
                <MenuItem key={item} value={item}>
                  {tCategory(item)}
                </MenuItem>
              ))}
            </TextField>

            <TextField
              select
              size="small"
              fullWidth
              label={t('filterPriority')}
              value={priority}
              onChange={(event) => apply({ priority: event.target.value || null })}
            >
              <MenuItem value="">{t('filterPriorityAny')}</MenuItem>
              {PRIORITIES.map((item) => (
                <MenuItem key={item} value={item}>
                  {item === 'high'
                    ? t('filterPriorityHigh')
                    : item === 'medium'
                      ? t('filterPriorityMedium')
                      : t('filterPriorityLow')}
                </MenuItem>
              ))}
            </TextField>
          </Stack>

          <Stack direction="row" spacing={1} alignItems="center">
            <TextField
              select
              size="small"
              label={t('sort')}
              value={sort}
              onChange={(event) => apply({ sort: event.target.value === 'priority' ? null : event.target.value })}
              sx={{ flex: 1 }}
            >
              {SORTS.map((item) => (
                <MenuItem key={item} value={item}>
                  {item === 'priority' ? t('sortPriority') : item === 'due' ? t('sortDue') : t('sortCreated')}
                </MenuItem>
              ))}
            </TextField>

            <Button
              size="small"
              variant={includeExcluded ? 'contained' : 'outlined'}
              onClick={() => apply({ excluded: includeExcluded ? null : '1' })}
              aria-pressed={includeExcluded}
              sx={{ flex: '0 0 auto', whiteSpace: 'nowrap' }}
            >
              {includeExcluded ? t('hideExcluded') : t('showExcluded')}
            </Button>
          </Stack>
        </Stack>
      ) : null}

      {hasFilters ? (
        <Box>
          <Typography
            component="button"
            type="button"
            onClick={() => router.replace(pathname, { scroll: false })}
            sx={{
              background: 'none',
              border: 'none',
              padding: 0,
              minHeight: 32,
              color: colors.celadon,
              fontSize: '0.8125rem',
              fontWeight: 600,
              cursor: 'pointer',
              textDecoration: 'underline',
            }}
          >
            {t('clearFilters')}
          </Typography>
        </Box>
      ) : null}
    </Stack>
  );
}
