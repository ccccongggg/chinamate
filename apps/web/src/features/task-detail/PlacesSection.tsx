'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import NearMeRoundedIcon from '@mui/icons-material/NearMeRounded';
import { useLocale, useTranslations } from 'next-intl';
import { localizeForMap, placeGroupFor } from '@/lib/places';
import { colors, radius } from '@/ui/theme';
import { StaticMapCard } from '@/ui/static-map/StaticMapCard';
import { TMapCanvas } from '@/ui/static-map/TMapCanvas';
import { tencentMarkerUrl } from '@/ui/static-map/map-links';

/**
 * 「这件事在哪办」——地图在上，地点说明在下。
 *
 * 上一版是「列表 / 地图」两个 Tab 二选一：一次只能看一样，看到图就看不到说明，对照得来回点。
 * 现在改成上下同屏：
 *   · 上面是地图，标着 1/2/3…；
 *   · 下面只显示**当前选中那一个**地点的说明，不把几个一次性铺开；
 *   · 点地图上的编号 → 下面的说明换成那一处。
 *
 * 为什么不做成「全列表 + 图」：这几个地点的说明都很短（一行是什么、一行在哪一带），
 * 铺成三四张卡片会把「知乎上大家怎么说」挤出首屏，信息密度反而不划算。
 *
 * 只有一个地点的任务不显示下面的卡片——没有可切换的对象，卡片只是重复地图上已有的信息。
 */
export function PlacesSection({ taskId }: { taskId: string }) {
  const t = useTranslations('places');
  const locale = useLocale();
  const isZh = locale === 'zh';

  const group = placeGroupFor(taskId);
  const [selectedId, setSelectedId] = useState<string | undefined>(group?.points[0]?.id);
  // GL JS 建图失败（SDK 被拦 / 网络不通）时退回静态图，再失败退回示意画布。
  const [glUnavailable, setGlUnavailable] = useState(false);

  if (!group) return null;

  const multiple = group.points.length > 1;
  const selected = group.points.find((point) => point.id === selectedId) ?? group.points[0];

  const labels = {
    openInMap: t('openInMap'),
    viewLarge: t('viewLarge'),
    close: t('close'),
    copyright: t('copyright'),
    schematic: t('schematic'),
  };

  const markers = group.points.map((point) => ({
    id: point.id,
    title: isZh ? point.title.zh : point.title.en,
    lat: point.lat,
    lng: point.lng,
  }));

  const hrefFor = (point: (typeof group.points)[number]) =>
    tencentMarkerUrl({
      point: { lat: point.lat, lng: point.lng },
      title: localizeForMap(point.title),
      address: point.address,
    });

  // 只有配了「GL 可用 Key」才上交互地图；静态图那个 Key 建的 GL 会是空白底图，所以两个变量分开。
  const interactive = Boolean(process.env.NEXT_PUBLIC_TMAP_KEY_GL) && !glUnavailable;

  const map = interactive ? (
    <>
      <TMapCanvas
        center={group.center}
        zoom={group.zoom}
        markers={markers}
        selectedId={selected.id}
        onSelect={multiple ? setSelectedId : undefined}
        ariaLabel={t('mapAria')}
        onUnavailable={() => setGlUnavailable(true)}
      />
      {/* 左对齐：右下角有常驻的助手悬浮球，按钮贴右会被它压住 */}
      <Stack direction="row" justifyContent="flex-start" spacing={0.5} sx={{ mt: 0.5 }}>
        <Button
          size="small"
          variant="text"
          href={hrefFor(selected)}
          target="_blank"
          rel="noreferrer"
          startIcon={<NearMeRoundedIcon fontSize="small" />}
          sx={{ minHeight: 36, px: 1 }}
        >
          {t('openInMap')}
        </Button>
      </Stack>
      <Typography variant="caption" sx={{ color: colors.muted, display: 'block', mt: 0.25 }}>
        {t('copyright')}
      </Typography>
    </>
  ) : (
    <StaticMapCard
      center={group.center}
      zoom={group.zoom}
      markers={markers}
      selectedId={selected.id}
      onSelect={multiple ? setSelectedId : undefined}
      openMapHref={hrefFor(selected)}
      labels={labels}
      ariaLabel={t('mapAria')}
    />
  );

  return (
    <section aria-labelledby="places-title">
      <Typography variant="h4" component="h2" id="places-title" sx={{ mb: 0.5 }}>
        {t('title')}
      </Typography>
      <Typography variant="caption" sx={{ color: colors.muted, display: 'block', mb: 1.25 }}>
        {t('subtitle')}
      </Typography>

      {map}

      {/* 按顺序排的紧凑列表：四处的名字一开始就都看得见（才谈得上"选"），
          但只有当前选中那条展开说明——不把说明书一次性铺满。
          这样「先后顺序」和「可切换」两件事同时成立。 */}
      {multiple ? (
        <Box component="ol" sx={{ listStyle: 'none', m: 0, p: 0, mt: 1.25 }}>
          {group.points.map((point, index) => {
            const active = point.id === selected.id;
            return (
              <Box component="li" key={point.id} sx={{ '& + &': { mt: 0.5 } }}>
                <Box
                  component="button"
                  type="button"
                  onClick={() => setSelectedId(point.id)}
                  aria-pressed={active}
                  sx={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1.25,
                    px: 1.25,
                    py: active ? 1.25 : 0.75,
                    textAlign: 'left',
                    font: 'inherit',
                    color: 'inherit',
                    cursor: 'pointer',
                    borderRadius: `${radius.card}px`,
                    border: `1px solid ${active ? colors.celadon : colors.border}`,
                    backgroundColor: active ? colors.surface : 'transparent',
                    transition: 'background-color 120ms ease, padding 120ms ease',
                    '&:hover': { backgroundColor: colors.surface },
                    '&:focus-visible': { outline: `2px solid ${colors.ink}`, outlineOffset: 2 },
                  }}
                >
                  <Box
                    aria-hidden="true"
                    sx={{
                      width: 24,
                      height: 24,
                      flexShrink: 0,
                      borderRadius: '50%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 12,
                      fontWeight: 600,
                      backgroundColor: active ? colors.amber : colors.celadon,
                      color: colors.surface,
                    }}
                  >
                    {index + 1}
                  </Box>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="body2" sx={{ fontWeight: active ? 600 : 400 }}>
                      {isZh ? point.title.zh : point.title.en}
                    </Typography>
                    {active ? (
                      <Typography variant="caption" sx={{ color: colors.muted, display: 'block' }}>
                        {isZh ? point.note.zh : point.note.en}
                      </Typography>
                    ) : null}
                  </Box>
                </Box>
              </Box>
            );
          })}
        </Box>
      ) : null}

      <Typography variant="caption" sx={{ color: colors.muted, display: 'block', mt: 1 }}>
        {t('sourceNote')}
      </Typography>
    </section>
  );
}
