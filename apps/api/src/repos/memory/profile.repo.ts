/**
 * 内存实现：档案（`user_profiles` + `profile_field_meta`）。
 *
 * 两条硬约束（docs/02 §4.1 ①）：
 * 1. 主表只存值，元信息**必须**成对写入；
 * 2. 每次写入 `row_version + 1`，`expected_version` 不匹配时抛 409 CONFLICT
 *    （乐观锁在内存实现里同样是「比较后再写」，语义与 PG 一致）。
 */
import { conflict } from '../../errors';
import type {
  ProfileFieldMetaRecord,
  ProfileRecord,
  ProfileRepository,
  ProfileWritableValues,
} from '../types';
import { fieldMetaKey } from './store';
import type { MemoryStore } from './store';

/** 新档案的默认值（与 drizzle schema 的列默认值保持一致）。 */
function defaultProfile(userId: string, at: Date): ProfileRecord {
  return {
    user_id: userId,
    ui_locale: 'en',
    ai_locale: 'en',
    nationality_code: null,
    current_country_code: null,
    current_city: null,
    target_city_id: null,
    target_school_id: null,
    arrival_date: null,
    study_level: null,
    program_type: null,
    visa_type: null,
    visa_status: 'unknown',
    accommodation_status: 'unknown',
    flight_status: 'unknown',
    timezone: 'Asia/Shanghai',
    onboarding_stage: 0,
    onboarding_completed_at: null,
    extra: {},
    row_version: 1,
    created_at: at,
    updated_at: at,
  };
}

/** 内存实现：档案。 */
export class MemoryProfileRepository implements ProfileRepository {
  constructor(private readonly store: MemoryStore) {}

  async get(userId: string): Promise<ProfileRecord | null> {
    const profile = this.store.profiles.get(userId);
    return profile === undefined ? null : { ...profile, extra: { ...profile.extra } };
  }

  async ensure(userId: string, at: Date): Promise<ProfileRecord> {
    const existing = this.store.profiles.get(userId);
    if (existing !== undefined) {
      return { ...existing };
    }
    const created = defaultProfile(userId, at);
    this.store.profiles.set(userId, created);
    return { ...created };
  }

  async update(
    userId: string,
    values: ProfileWritableValues,
    options: { expected_version?: number; at: Date },
  ): Promise<ProfileRecord> {
    const existing = this.store.profiles.get(userId);
    if (existing === undefined) {
      throw conflict('Profile does not exist for this user.', { user_id: userId });
    }
    if (
      options.expected_version !== undefined &&
      options.expected_version !== existing.row_version
    ) {
      throw conflict('Profile was modified by another request.', {
        expected_version: options.expected_version,
        current_version: existing.row_version,
      });
    }

    const next: ProfileRecord = { ...existing };
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) {
        continue;
      }
      // 只覆盖出现的键（PATCH 语义），`undefined` 视为"未传"
      (next as unknown as Record<string, unknown>)[key] = value;
    }
    next.row_version = existing.row_version + 1;
    next.updated_at = options.at;
    this.store.profiles.set(userId, next);
    return { ...next };
  }

  async listFieldMeta(userId: string): Promise<ProfileFieldMetaRecord[]> {
    const rows: ProfileFieldMetaRecord[] = [];
    for (const [key, value] of this.store.fieldMeta.entries()) {
      if (key.startsWith(`${userId}|`)) {
        rows.push({ ...value });
      }
    }
    return rows.sort((left, right) => left.field_name.localeCompare(right.field_name));
  }

  async upsertFieldMeta(entries: ProfileFieldMetaRecord[]): Promise<void> {
    for (const entry of entries) {
      this.store.fieldMeta.set(fieldMetaKey(entry.user_id, entry.field_name), { ...entry });
    }
  }
}
