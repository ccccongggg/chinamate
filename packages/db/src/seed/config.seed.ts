/**
 * 基础配置种子：城市 / 学校 / 运营参数。
 *
 * 原则（ADR-011）：代码里**零硬编码**城市名与学校名——它们是数据，不是逻辑。
 * 所有种子一律 `is_active=false` / `verification_status='unverified'`：
 * 未核验的内容不得展示为确定事实（PRD 硬约束 #2）。
 *
 * 运行：`pnpm --filter @cm/db seed:config`（需要 DATABASE_URL；否则只打印说明）
 */
import { pathToFileURL } from 'node:url';
import { closePool, hasDatabase, requireDb } from '../client.js';
import { appConfig, cities, schools } from '../schema/index.js';

export interface CitySeed {
  readonly id: string;
  readonly nameEn: string;
  readonly nameZh: string;
  readonly countryCode: string;
  readonly timezone: string;
  readonly isActive: boolean;
}

export interface SchoolSeed {
  readonly id: string;
  readonly cityId: string;
  readonly nameEn: string;
  readonly nameZh: string;
  /** 官方国际学生办公室链接：核验通过后再填，禁止臆造。 */
  readonly intlOfficeUrl: string | null;
  readonly verificationStatus: 'unverified' | 'pending_review' | 'verified' | 'stale' | 'deprecated';
  readonly isActive: boolean;
}

/** 3 个试点候选城市（未核验 → 不激活）。 */
export const CITY_SEED: readonly CitySeed[] = [
  { id: 'beijing', nameEn: 'Beijing', nameZh: '北京', countryCode: 'CN', timezone: 'Asia/Shanghai', isActive: false },
  { id: 'shanghai', nameEn: 'Shanghai', nameZh: '上海', countryCode: 'CN', timezone: 'Asia/Shanghai', isActive: false },
  { id: 'chengdu', nameEn: 'Chengdu', nameZh: '成都', countryCode: 'CN', timezone: 'Asia/Shanghai', isActive: false },
];

/** 2 所学校占位（官方链接与核验状态由内容运营补齐）。 */
export const SCHOOL_SEED: readonly SchoolSeed[] = [
  {
    id: 'tsinghua',
    cityId: 'beijing',
    nameEn: 'Tsinghua University',
    nameZh: '清华大学',
    intlOfficeUrl: null,
    verificationStatus: 'unverified',
    isActive: false,
  },
  {
    id: 'fudan',
    cityId: 'shanghai',
    nameEn: 'Fudan University',
    nameZh: '复旦大学',
    intlOfficeUrl: null,
    verificationStatus: 'unverified',
    isActive: false,
  },
];

/** 运营参数：免发版即可调整（与 user_notification_settings 的默认值同源）。 */
export const APP_CONFIG_SEED: readonly { key: string; value: unknown; description: string }[] = [
  { key: 'notification.max_per_day.default', value: 3, description: '每日提醒上限默认值' },
  { key: 'notification.quiet_hours.default', value: { start: '22:00', end: '08:00' }, description: '默认免打扰时段（用户本地时间）' },
  { key: 'plan.window_days', value: 30, description: '计划规划窗口（天）' },
  { key: 'knowledge.review_period_days.high_risk', value: 90, description: '高风险来源复核周期（天）' },
];

/**
 * 写入配置种子（幂等：已存在的行不覆盖）。
 *
 * 不覆盖的原因：运营可能在库里手工激活了某城市，重跑种子不应把它改回去。
 */
export async function seedConfig(): Promise<{ cities: number; schools: number; appConfig: number }> {
  const db = requireDb();

  const insertedCities = await db
    .insert(cities)
    .values(
      CITY_SEED.map((city) => ({
        id: city.id,
        nameEn: city.nameEn,
        nameZh: city.nameZh,
        countryCode: city.countryCode,
        timezone: city.timezone,
        isActive: city.isActive,
      })),
    )
    .onConflictDoNothing()
    .returning({ id: cities.id });

  const insertedSchools = await db
    .insert(schools)
    .values(
      SCHOOL_SEED.map((school) => ({
        id: school.id,
        cityId: school.cityId,
        nameEn: school.nameEn,
        nameZh: school.nameZh,
        intlOfficeUrl: school.intlOfficeUrl,
        verificationStatus: school.verificationStatus,
        isActive: school.isActive,
      })),
    )
    .onConflictDoNothing()
    .returning({ id: schools.id });

  const insertedConfig = await db
    .insert(appConfig)
    .values(
      APP_CONFIG_SEED.map((item) => ({
        key: item.key,
        value: item.value,
        description: item.description,
        updatedBy: 'seed',
      })),
    )
    .onConflictDoNothing()
    .returning({ key: appConfig.key });

  return {
    cities: insertedCities.length,
    schools: insertedSchools.length,
    appConfig: insertedConfig.length,
  };
}

/** 入口：`tsx src/seed/config.seed.ts`。未配置数据库时只打印说明并正常退出。 */
async function main(): Promise<void> {
  if (!hasDatabase()) {
    console.log('[cm/db] DATABASE_URL 未配置，跳过种子写入。默认内存仓储无需种子数据。');
    return;
  }
  const result = await seedConfig();
  console.log(
    `[cm/db] 配置种子完成：cities +${result.cities}，schools +${result.schools}，app_config +${result.appConfig}`,
  );
  await closePool();
}

const entry = process.argv[1];
const isDirectRun = typeof entry === 'string' && import.meta.url === pathToFileURL(entry).href;

if (isDirectRun) {
  main().catch(async (error: unknown) => {
    console.error('[cm/db] 种子写入失败:', error instanceof Error ? error.message : String(error));
    await closePool();
    process.exitCode = 1;
  });
}
