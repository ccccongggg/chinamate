/**
 * 用户档案契约（渐进式采集）。
 *
 * 核心语义（docs/02 §4.1 ①）：
 * - 主表只存值，值的「来源 / 置信状态 / 更新时间」另存在 `profile_field_meta`。
 * - `confidence='inferred'` 的值对规则引擎表现为 unknown，只能推出 `needs_confirmation`。
 *   这条由 rule-engine 的 predicate 层落地，契约层只负责形状。
 */
import { z } from 'zod';
import { CountryCodeSchema, HttpUrlSchema, IdSchema, ISODateSchema, ISODateTimeSchema, LocaleSchema } from './common.js';

/** 字段值来源。写入时必须显式传入，无默认值（避免"忘记标注"被当成用户确认）。 */
export const FieldSourceSchema = z.enum(['user_input', 'system_inferred', 'imported', 'rule_derived']);
export type FieldSource = z.infer<typeof FieldSourceSchema>;

/** 置信状态。`inferred` 对规则引擎等价于 unknown。 */
export const ConfidenceSchema = z.enum(['confirmed', 'inferred', 'unknown']);
export type Confidence = z.infer<typeof ConfidenceSchema>;

/**
 * 签证状态。
 * 契约冻结值：unknown / none / applying / applied / approved。
 * 另兼容 docs/02 §4.2 DDL 注释中的 not_started（≈none）、rejected，
 * 避免 API 层把 DB 值映射成非法枚举。
 */
export const VisaStatusSchema = z.enum(['unknown', 'none', 'not_started', 'applying', 'applied', 'approved', 'rejected']);
export type VisaStatus = z.infer<typeof VisaStatusSchema>;

/** 住宿状态。契约冻结值 unknown / none / arranged，兼容 DB 注释的 secured / not_secured。 */
export const AccommodationStatusSchema = z.enum(['unknown', 'none', 'not_secured', 'secured', 'arranged']);
export type AccommodationStatus = z.infer<typeof AccommodationStatusSchema>;

/** 航班状态（与 `has_flight` 并存：has_flight 是简化布尔，flight_status 是可解释状态）。 */
export const FlightStatusSchema = z.enum(['unknown', 'booked', 'not_booked']);
export type FlightStatus = z.infer<typeof FlightStatusSchema>;

/** 单个字段的元信息（GET /profile 的 `fields[]`）。 */
export const ProfileFieldMetaSchema = z.object({
  field: z.string().min(1),
  source: FieldSourceSchema,
  confidence: ConfidenceSchema,
  updated_at: ISODateTimeSchema,
  confirmed_at: ISODateTimeSchema.nullish(),
  raw_input: z.string().nullish(),
});
export type ProfileFieldMeta = z.infer<typeof ProfileFieldMetaSchema>;

/**
 * 档案本体（最小档案 + 按需补充字段）。
 *
 * 字段命名说明：`nationality` / `current_location` 为本轮契约冻结的简化命名；
 * `nationality_code` / `current_country_code` / `current_city` 与 DB 列名一致，
 * 二者均为可选，API mapper 负责同时填充，避免上下游命名漂移导致 500。
 */
export const ProfileSchema = z.object({
  // ---- 最小档案 ----
  nationality: z.string().min(1).max(64).optional(),
  nationality_code: CountryCodeSchema.optional(),
  current_location: z.string().min(1).max(128).optional(),
  current_country_code: CountryCodeSchema.optional(),
  current_city: z.string().min(1).max(128).optional(),
  target_city_id: IdSchema.optional(),
  target_school_id: IdSchema.optional(),
  arrival_date: ISODateSchema.nullable().optional(),
  ui_locale: LocaleSchema.default('en'),
  ai_locale: LocaleSchema.default('en'),
  // ---- 按需补充 ----
  visa_status: VisaStatusSchema.default('unknown'),
  visa_type: z.string().min(1).max(32).optional(),
  accommodation_status: AccommodationStatusSchema.default('unknown'),
  has_flight: z.boolean().optional(),
  /** 渐进式采集：由用户明确回答，供高风险/通用任务的 trigger 谓词使用。 */
  plan_to_study_in_china: z.boolean().nullable().optional(),
  has_admission_offer: z.boolean().nullable().optional(),
  passport_valid_6m: z.boolean().nullable().optional(),
  flight_status: FlightStatusSchema.default('unknown'),
  study_level: z.string().min(1).max(64).optional(),
  program_type: z.string().min(1).max(64).optional(),
  timezone: z.string().min(1).max(64).default('Asia/Shanghai'),
  onboarding_stage: z.number().int().min(0).max(10).default(0),
  onboarding_completed_at: ISODateTimeSchema.nullable().optional(),
  extra: z.record(z.string(), z.unknown()).optional(),
  /** 乐观锁版本号；PATCH 时用 `expected_version` 携带。 */
  row_version: z.number().int().min(0).optional(),
});
export type Profile = z.infer<typeof ProfileSchema>;

/**
 * 可写入档案的字段清单（顺序即引导流程的提问顺序）。
 * `PROFILE_FIELD_KEYS` 是唯一来源：service 写 meta、前端生成表单都从这里取。
 */
export const PROFILE_FIELD_KEYS = [
  'nationality',
  'nationality_code',
  'current_location',
  'current_country_code',
  'current_city',
  'target_city_id',
  'target_school_id',
  'arrival_date',
  'ui_locale',
  'ai_locale',
  'visa_status',
  'visa_type',
  'accommodation_status',
  'has_flight',
  'flight_status',
  'study_level',
  'program_type',
  'timezone',
  // 渐进式采集：模板谓词需要，遇到任务时再问，存入 profile.extra
  'plan_to_study_in_china',
  'has_admission_offer',
  'passport_valid_6m',
] as const;
export type ProfileFieldKey = (typeof PROFILE_FIELD_KEYS)[number];

/** 最小档案字段：缺这些仍能生成计划，但会有 `MISSING_*` 警告。 */
export const MINIMAL_PROFILE_FIELDS = ['nationality', 'target_city_id', 'target_school_id', 'arrival_date'] as const;

/** 建议但非必需字段（PRD 10.1：非必要字段可跳过）。 */
export const RECOMMENDED_PROFILE_FIELDS = ['study_level', 'accommodation_status', 'visa_status'] as const;

/**
 * PATCH /profile 请求体：只发改动字段，未出现的字段不动。
 * 禁止 `user_id` / `created_at` / `row_version`（row_version 走 expected_version）。
 */
export const ProfilePatchSchema = z.object({
  nationality: z.string().min(1).max(64).optional(),
  nationality_code: CountryCodeSchema.optional(),
  current_location: z.string().min(1).max(128).optional(),
  current_country_code: CountryCodeSchema.optional(),
  current_city: z.string().min(1).max(128).optional(),
  target_city_id: IdSchema.nullable().optional(),
  target_school_id: IdSchema.nullable().optional(),
  arrival_date: ISODateSchema.nullable().optional(),
  ui_locale: LocaleSchema.optional(),
  ai_locale: LocaleSchema.optional(),
  visa_status: VisaStatusSchema.optional(),
  visa_type: z.string().min(1).max(32).nullable().optional(),
  accommodation_status: AccommodationStatusSchema.optional(),
  has_flight: z.boolean().optional(),
  plan_to_study_in_china: z.boolean().nullable().optional(),
  has_admission_offer: z.boolean().nullable().optional(),
  passport_valid_6m: z.boolean().nullable().optional(),
  flight_status: FlightStatusSchema.optional(),
  study_level: z.string().min(1).max(64).nullable().optional(),
  program_type: z.string().min(1).max(64).nullable().optional(),
  timezone: z.string().min(1).max(64).optional(),
  onboarding_stage: z.number().int().min(0).max(10).optional(),
  /** 并发控制：与当前 row_version 不匹配 → 409 CONFLICT。 */
  expected_version: z.number().int().min(0).optional(),
});
export type ProfilePatch = z.infer<typeof ProfilePatchSchema>;

/** GET/PATCH /profile 响应。`done=false` 表示渐进式采集还需继续问。 */
export const ProfileResponseSchema = z.object({
  profile: ProfileSchema,
  fields: z.array(ProfileFieldMetaSchema).default([]),
  done: z.boolean().default(false),
  missing_recommended_fields: z.array(z.string()).default([]),
});
export type ProfileResponse = z.infer<typeof ProfileResponseSchema>;

/** GET /config：城市与学校引用（公开、可缓存 1h）。 */
export const CityRefSchema = z.object({
  id: IdSchema,
  name_en: z.string().min(1),
  name_zh: z.string().min(1),
  country_code: CountryCodeSchema.default('CN'),
  timezone: z.string().min(1).default('Asia/Shanghai'),
  is_active: z.boolean().default(false),
});
export type CityRef = z.infer<typeof CityRefSchema>;

export const SchoolRefSchema = z.object({
  id: IdSchema,
  city_id: IdSchema.nullish(),
  name_en: z.string().min(1),
  name_zh: z.string().min(1),
  intl_office_url: HttpUrlSchema.nullish(),
  verification_status: z.enum(['unverified', 'pending_review', 'verified', 'stale', 'deprecated']).default('unverified'),
  last_verified_at: ISODateTimeSchema.nullish(),
  is_active: z.boolean().default(false),
});
export type SchoolRef = z.infer<typeof SchoolRefSchema>;

/** GET /config 响应。 */
export const ConfigResponseSchema = z.object({
  cities: z.array(CityRefSchema),
  schools: z.array(SchoolRefSchema),
  locales: z.array(LocaleSchema),
});
export type ConfigResponse = z.infer<typeof ConfigResponseSchema>;
