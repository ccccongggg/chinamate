/**
 * 档案服务（渐进式采集）。
 *
 * 核心语义（docs/02 §4.1 ①）：**主表存值，`profile_field_meta` 存「来源 / 可信度 / 更新时间」**。
 * 因此每一次 PATCH 都必须成对写入两条：主表列 + meta 行。漏写 meta 的后果很隐蔽——
 * 规则引擎会把该字段当作 `unknown`，任务永远停在 `needs_confirmation`。
 *
 * 抵达日变更会触发一次重算（`arrival_date_changed`），并把「哪些任务的截止日变了」
 * 一起返回：用户需要理解变化，而不是看着数字自己变。
 */
import {
  MINIMAL_PROFILE_FIELDS,
  PROFILE_FIELD_KEYS,
  ProfileResponseSchema,
  RECOMMENDED_PROFILE_FIELDS,
  type Locale,
  type Profile,
  type ProfileFieldMeta,
  type ProfilePatch,
  type ProfileResponse,
} from '@cm/contracts';
import { z } from 'zod';
import type { Repository, ProfileFieldMetaRecord, ProfileRecord } from '../../repos/types';
import { PlansService } from '../plans/plans.service';

/**
 * `PATCH /profile` 的响应 = 契约 `ProfileResponse` + 重算摘要。
 *
 * 这里用 `.extend` 而不是另造形状：`profile` / `fields` / `done` 仍然逐字段走契约校验，
 * 只是额外挂两个「本次副作用」字段（team-lead 任务卡明确要求返回它们）。
 */
export const ProfilePatchResponseSchema = ProfileResponseSchema.extend({
  recomputed: z.boolean().optional(),
  changed_tasks: z
    .array(
      z.object({
        task_id: z.string().min(1),
        status: z.string().min(1),
        due_at: z.string().nullable(),
      }),
    )
    .optional(),
});
export type ProfilePatchResponse = z.infer<typeof ProfilePatchResponseSchema>;

/** 允许写 meta 的字段（`expected_version` 不在 `PROFILE_FIELD_KEYS` 里，天然被排除）。 */
const META_FIELDS = new Set<string>(PROFILE_FIELD_KEYS);

/** 档案服务。 */
export class ProfileService {
  constructor(
    private readonly repo: Repository,
    private readonly plans: PlansService,
  ) {}

  /** 读取档案（含字段级 meta）。 */
  async get(userId: string): Promise<ProfileResponse> {
    const now = new Date();
    const profile = await this.repo.profiles.ensure(userId, now);
    const metaRows = await this.repo.profiles.listFieldMeta(userId);
    return this.present(profile, metaRows);
  }

  /**
   * 部分更新：只改传入字段，每个字段写一行 meta（source=user_input / confidence=confirmed）。
   */
  async patch(userId: string, patch: ProfilePatch): Promise<ProfilePatchResponse> {
    const now = new Date();
    const current = await this.repo.profiles.ensure(userId, now);

    const { expected_version: expectedVersion, ...rawValues } = patch;
    const values: Record<string, unknown> = {};
    const extra: Record<string, unknown> = { ...current.extra };
    const metaEntries: ProfileFieldMetaRecord[] = [];
    let extraChanged = false;

    for (const [key, value] of Object.entries(rawValues)) {
      if (value === undefined || !META_FIELDS.has(key)) {
        continue;
      }
      switch (key) {
        // 展示用文本字段没有独立列：落在 `extra` 里，避免为一个可选展示字段加列
        case 'nationality':
          extra['nationality'] = value;
          extraChanged = true;
          break;
        case 'current_location':
          extra['current_location'] = value;
          extraChanged = true;
          break;
        case 'has_flight':
        case 'plan_to_study_in_china':
        case 'has_admission_offer':
        case 'passport_valid_6m':
          // 渐进式采集字段：没有独立列，落 extra；引擎快照从这里读。
          extra[key] = value;
          extraChanged = true;
          break;
        default:
          // 主表列名与契约字段名一致（snake_case），直接写入
          values[key] = value;
          break;
      }
      metaEntries.push({
        user_id: userId,
        field_name: key,
        source: 'user_input',
        confidence: 'confirmed',
        updated_at: now,
        confirmed_at: now,
        raw_input: typeof value === 'string' ? value : JSON.stringify(value),
      });
    }

    if (extraChanged) {
      values['extra'] = extra;
    }

    const arrivalChanged =
      patch.arrival_date !== undefined && patch.arrival_date !== current.arrival_date;

    const updated =
      Object.keys(values).length === 0
        ? current
        : await this.repo.profiles.update(
            userId,
            values as Parameters<Repository['profiles']['update']>[1],
            {
              ...(expectedVersion === undefined ? {} : { expected_version: expectedVersion }),
              at: now,
            },
          );

    if (metaEntries.length > 0) {
      await this.repo.profiles.upsertFieldMeta(metaEntries);
    }

    const metaRows = await this.repo.profiles.listFieldMeta(userId);
    const base = this.present(updated, metaRows);

    if (!arrivalChanged) {
      return base;
    }

    // 抵达日变了：重算截止日与优先级（不动适用性，docs/02 §6.9）
    const result = await this.plans.recompute(userId, 'arrival_date_changed');
    const tasks = await this.repo.plans.listTasks(userId);
    const changedTasks = tasks
      .filter((task) => result.changed_task_ids.includes(task.task_id))
      .map((task) => ({
        task_id: task.task_id,
        status: task.status,
        due_at: task.due_at === null ? null : task.due_at.toISOString(),
      }));

    return ProfilePatchResponseSchema.parse({
      ...base,
      recomputed: true,
      changed_tasks: changedTasks,
    });
  }

  /** DB 行 → 契约（同时填充 `nationality` / `current_location` 这类兼容字段）。 */
  present(profile: ProfileRecord, metaRows: readonly ProfileFieldMetaRecord[]): ProfileResponse {
    const domain: Profile = {
      ...(typeof profile.extra['nationality'] === 'string'
        ? { nationality: profile.extra['nationality'] }
        : profile.nationality_code !== null
          ? { nationality: profile.nationality_code }
          : {}),
      ...(profile.nationality_code === null ? {} : { nationality_code: profile.nationality_code }),
      ...(typeof profile.extra['current_location'] === 'string'
        ? { current_location: profile.extra['current_location'] }
        : {}),
      ...(profile.current_country_code === null ? {} : { current_country_code: profile.current_country_code }),
      ...(profile.current_city === null ? {} : { current_city: profile.current_city }),
      ...(profile.target_city_id === null ? {} : { target_city_id: profile.target_city_id }),
      ...(profile.target_school_id === null ? {} : { target_school_id: profile.target_school_id }),
      arrival_date: profile.arrival_date,
      ui_locale: profile.ui_locale,
      ai_locale: profile.ai_locale,
      visa_status: asVisaStatus(profile.visa_status),
      ...(profile.visa_type === null ? {} : { visa_type: profile.visa_type }),
      accommodation_status: asAccommodationStatus(profile.accommodation_status),
      ...(typeof profile.extra['has_flight'] === 'boolean' ? { has_flight: profile.extra['has_flight'] } : {}),
      ...(typeof profile.extra['plan_to_study_in_china'] === 'boolean'
        ? { plan_to_study_in_china: profile.extra['plan_to_study_in_china'] }
        : {}),
      ...(typeof profile.extra['has_admission_offer'] === 'boolean'
        ? { has_admission_offer: profile.extra['has_admission_offer'] }
        : {}),
      ...(typeof profile.extra['passport_valid_6m'] === 'boolean'
        ? { passport_valid_6m: profile.extra['passport_valid_6m'] }
        : {}),
      flight_status: asFlightStatus(profile.flight_status),
      ...(profile.study_level === null ? {} : { study_level: profile.study_level }),
      ...(profile.program_type === null ? {} : { program_type: profile.program_type }),
      timezone: profile.timezone,
      onboarding_stage: profile.onboarding_stage,
      onboarding_completed_at:
        profile.onboarding_completed_at === null ? null : profile.onboarding_completed_at.toISOString(),
      extra: profile.extra,
      row_version: profile.row_version,
    };

    const fields: ProfileFieldMeta[] = metaRows.map((row) => ({
      field: row.field_name,
      source: row.source,
      confidence: row.confidence,
      updated_at: row.updated_at.toISOString(),
      confirmed_at: row.confirmed_at === null ? null : row.confirmed_at.toISOString(),
      raw_input: row.raw_input,
    }));

    const missingMinimal = MINIMAL_PROFILE_FIELDS.filter((field) => !hasValue(domain, field));
    const missingRecommended = RECOMMENDED_PROFILE_FIELDS.filter((field) => !hasValue(domain, field));

    return ProfileResponseSchema.parse({
      profile: domain,
      fields,
      done: missingMinimal.length === 0,
      missing_recommended_fields: [...missingRecommended],
    });
  }
}

/** 判断契约字段是否有值（`arrival_date=null` 视为没有）。 */
function hasValue(profile: Profile, field: string): boolean {
  const value = (profile as unknown as Record<string, unknown>)[field];
  if (value === undefined || value === null) {
    return false;
  }
  if (typeof value === 'string') {
    return value.trim().length > 0;
  }
  return true;
}

function asVisaStatus(value: string | null): Profile['visa_status'] {
  const allowed = ['unknown', 'none', 'not_started', 'applying', 'applied', 'approved', 'rejected'] as const;
  if (value !== null && (allowed as readonly string[]).includes(value)) {
    return value as Profile['visa_status'];
  }
  return 'unknown';
}

function asAccommodationStatus(value: string | null): Profile['accommodation_status'] {
  const allowed = ['unknown', 'none', 'not_secured', 'secured', 'arranged'] as const;
  if (value !== null && (allowed as readonly string[]).includes(value)) {
    return value as Profile['accommodation_status'];
  }
  return 'unknown';
}

function asFlightStatus(value: string | null): Profile['flight_status'] {
  const allowed = ['unknown', 'booked', 'not_booked'] as const;
  if (value !== null && (allowed as readonly string[]).includes(value)) {
    return value as Profile['flight_status'];
  }
  return 'unknown';
}

/** 供其它服务复用：档案当前语言。 */
export function profileLocale(profile: ProfileRecord): Locale {
  return profile.ui_locale;
}

