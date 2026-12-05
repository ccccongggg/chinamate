'use client';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import type { TaskDetail } from '@cm/contracts';
import { MetaChip } from '@/ui/StatusChip';
import { colors } from '@/ui/theme';

/** 步骤 / 材料 / 完成标准：严格按服务端快照渲染，不在前端补内容。 */
export function StepsAndMaterials({ task }: { task: TaskDetail }) {
  const t = useTranslations('taskDetail');

  return (
    <Stack spacing={2.5}>
      <section aria-labelledby="steps-title">
        <Typography variant="h4" component="h2" id="steps-title" sx={{ mb: 1 }}>
          {t('stepsTitle')}
        </Typography>
        {task.steps.length === 0 ? (
          <Typography variant="body2" sx={{ color: colors.muted }}>
            {t('stepsEmpty')}
          </Typography>
        ) : (
          <Stack component="ol" spacing={1} sx={{ m: 0, pl: 2.5 }}>
            {[...task.steps]
              .sort((a, b) => a.order - b.order)
              .map((step) => (
                <Typography component="li" key={`${step.order}-${step.text}`} variant="body2" sx={{ pl: 0.5 }}>
                  {step.text}
                </Typography>
              ))}
          </Stack>
        )}
      </section>

      <section aria-labelledby="materials-title">
        <Typography variant="h4" component="h2" id="materials-title" sx={{ mb: 1 }}>
          {t('materialsTitle')}
        </Typography>
        {task.materials.length === 0 ? (
          <Typography variant="body2" sx={{ color: colors.muted }}>
            {t('materialsEmpty')}
          </Typography>
        ) : (
          <Stack spacing={1}>
            {task.materials.map((material) => (
              <Card key={material.item} variant="outlined" sx={{ backgroundColor: colors.surface }}>
                <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                  <Stack direction="row" spacing={1} alignItems="flex-start">
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography variant="body2" sx={{ fontWeight: 500 }}>
                        {material.item}
                      </Typography>
                      {material.note ? (
                        <Typography variant="caption" sx={{ color: colors.muted }}>
                          {material.note}
                        </Typography>
                      ) : null}
                    </Box>
                    <MetaChip
                      label={material.required ? t('materialRequired') : t('materialOptional')}
                      tone={material.required ? 'accent' : 'neutral'}
                    />
                  </Stack>
                </CardContent>
              </Card>
            ))}
          </Stack>
        )}
      </section>

      {task.completion_criteria.length > 0 ? (
        <section aria-labelledby="criteria-title">
          <Typography variant="h4" component="h2" id="criteria-title" sx={{ mb: 1 }}>
            {t('criteriaTitle')}
          </Typography>
          <Stack component="ul" spacing={0.75} sx={{ m: 0, pl: 2.5 }}>
            {task.completion_criteria.map((criterion) => (
              <Typography component="li" key={criterion.key} variant="body2">
                {criterion.text}
              </Typography>
            ))}
          </Stack>
        </section>
      ) : null}
    </Stack>
  );
}
