/**
 * Postgres 全量种子入口（ict-huawei 线，ECS / RDS 内网环境执行）。
 *
 * 覆盖：城市 / 学校 / 运营配置（app_config）/ 知识来源（19 条）/ 文化内容（16 篇）。
 * 幂等：已存在的行 `onConflictDoNothing`，不会覆盖运营在库里手工激活的城市 / 学校。
 *
 * 运行（需先注入 `DATABASE_URL`，见 `ict-huawei/env.example.huawei`）：
 *   pnpm --filter @cm/api tsx src/seed/db-seed.ts
 *
 * 本机无 PG 时：脚本检测到 `DATABASE_URL` 为空会跳过并正常退出，不报错；
 * 内存仓储演示链路不依赖本种子。
 */
import { pathToFileURL } from 'node:url';
import { closePool, hasDatabase, requireDb, schema } from '@cm/db';
import { CITY_SEEDS, SCHOOL_SEEDS } from './config-data';
import { CULTURE_ARTICLE_SEEDS } from './culture-articles';
import { KNOWLEDGE_SOURCE_SEEDS } from './knowledge-sources';

/** 运营参数（与 `@cm/db` 的 config 种子同源，免发版可调）。 */
const APP_CONFIG_SEED: readonly { key: string; value: unknown; description: string }[] = [
  { key: 'notification.max_per_day.default', value: 3, description: '每日提醒上限默认值' },
  {
    key: 'notification.quiet_hours.default',
    value: { start: '22:00', end: '08:00' },
    description: '默认免打扰时段（用户本地时间）',
  },
  { key: 'plan.window_days', value: 30, description: '计划规划窗口（天）' },
  {
    key: 'knowledge.review_period_days.high_risk',
    value: 90,
    description: '高风险来源复核周期（天）',
  },
];

async function seedCities() {
  const db = requireDb();
  const inserted = await db
    .insert(schema.cities)
    .values(
      CITY_SEEDS.map((city) => ({
        id: city.id,
        nameEn: city.name_en,
        nameZh: city.name_zh,
        countryCode: city.country_code,
        timezone: city.timezone,
        isActive: city.is_active,
      })),
    )
    .onConflictDoNothing()
    .returning({ id: schema.cities.id });
  return inserted.length;
}

async function seedSchools() {
  const db = requireDb();
  const inserted = await db
    .insert(schema.schools)
    .values(
      SCHOOL_SEEDS.map((school) => ({
        id: school.id,
        cityId: school.city_id,
        nameEn: school.name_en,
        nameZh: school.name_zh,
        intlOfficeUrl: school.intl_office_url,
        verificationStatus: school.verification_status,
        lastVerifiedAt: school.last_verified_at,
        isActive: school.is_active,
      })),
    )
    .onConflictDoNothing()
    .returning({ id: schema.schools.id });
  return inserted.length;
}

async function seedAppConfig() {
  const db = requireDb();
  const inserted = await db
    .insert(schema.appConfig)
    .values(
      APP_CONFIG_SEED.map((item) => ({
        key: item.key,
        value: item.value,
        description: item.description,
        updatedBy: 'seed',
      })),
    )
    .onConflictDoNothing()
    .returning({ key: schema.appConfig.key });
  return inserted.length;
}

async function seedKnowledgeSources() {
  const db = requireDb();
  const inserted = await db
    .insert(schema.knowledgeSources)
    .values(
      KNOWLEDGE_SOURCE_SEEDS.map((source) => ({
        sourceId: source.source_id,
        title: source.title,
        publisher: source.publisher,
        sourceUrl: source.url,
        jurisdiction: source.jurisdiction,
        riskLevel: source.risk_level,
        applicableScope: source.applicable_scope,
        scopeSpecificity: source.scope_specificity,
        verificationStatus: source.verification_status,
        lastVerifiedAt: source.last_verified_at,
        verifiedBy: source.verified_by,
        reviewDueAt: source.review_due_at,
        lang: source.lang,
        ingestStatus: source.ingest_status,
        updatedAt: source.updated_at,
      })),
    )
    .onConflictDoNothing()
    .returning({ sourceId: schema.knowledgeSources.sourceId });
  return inserted.length;
}

async function seedCultureArticles() {
  const db = requireDb();
  const inserted = await db
    .insert(schema.cultureArticles)
    .values(
      CULTURE_ARTICLE_SEEDS.map((article) => ({
        id: article.id,
        category: article.category,
        scope: article.scope,
        titleEn: article.title_en,
        titleZh: article.title_zh,
        summaryEn: article.summary_en,
        summaryZh: article.summary_zh,
        bodyMdEn: article.body_md_en,
        bodyMdZh: article.body_md_zh,
        tags: article.tags,
        relatedTaskIds: article.related_task_ids,
        sourceUrl: article.source_url,
        status: article.status,
        publishedAt: article.published_at,
        updatedAt: article.updated_at,
      })),
    )
    .onConflictDoNothing()
    .returning({ id: schema.cultureArticles.id });
  return inserted.length;
}

async function main(): Promise<void> {
  if (!hasDatabase()) {
    console.log('[seed/db] DATABASE_URL 未配置，跳过 Postgres 种子。默认内存仓储无需种子数据。');
    return;
  }
  const cities = await seedCities();
  const schools = await seedSchools();
  const appConfig = await seedAppConfig();
  const knowledge = await seedKnowledgeSources();
  const culture = await seedCultureArticles();
  console.log(
    `[seed/db] 种子完成：cities +${cities}，schools +${schools}，app_config +${appConfig}，` +
      `knowledge_sources +${knowledge}，culture_articles +${culture}`,
  );
  await closePool();
}

const entry = process.argv[1];
const isDirectRun = typeof entry === 'string' && import.meta.url === pathToFileURL(entry).href;

if (isDirectRun) {
  main().catch(async (error: unknown) => {
    console.error('[seed/db] 种子写入失败:', error instanceof Error ? error.message : String(error));
    await closePool();
    process.exitCode = 1;
  });
}
