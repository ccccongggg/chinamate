/**
 * Postgres 仓储：档案（`user_profiles` + `profile_field_meta`）。
 *
 * 乐观锁语义与内存实现一致：`expected_version` 不匹配抛 409；每次写 `row_version + 1`。
 * 元信息与主表成对写入；upsert 冲突时更新来源 / 置信 / 时间戳。
 */
import { conflict } from '../../errors';
import { and, eq, requireDb, schema, sql } from './_context';
import type {
  ProfileFieldMetaRecord,
  ProfileRecord,
  ProfileRepository,
  ProfileWritableValues,
} from '../types';

type ProfileRow = typeof schema.userProfiles.$inferSelect;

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

function rowToProfile(row: ProfileRow): ProfileRecord {
  return {
    user_id: row.userId,
    ui_locale: row.uiLocale as ProfileRecord['ui_locale'],
    ai_locale: row.aiLocale as ProfileRecord['ai_locale'],
    nationality_code: row.nationalityCode,
    current_country_code: row.currentCountryCode,
    current_city: row.currentCity,
    target_city_id: row.targetCityId,
    target_school_id: row.targetSchoolId,
    arrival_date: row.arrivalDate,
    study_level: row.studyLevel,
    program_type: row.programType,
    visa_type: row.visaType,
    visa_status: row.visaStatus,
    accommodation_status: row.accommodationStatus,
    flight_status: row.flightStatus,
    timezone: row.timezone,
    onboarding_stage: row.onboardingStage,
    onboarding_completed_at: row.onboardingCompletedAt,
    extra: (row.extra ?? {}) as Record<string, unknown>,
    row_version: row.rowVersion,
    created_at: row.createdAt,
    updated_at: row.updatedAt,
  };
}

/** 档案可写字段 → 列对象（仅出现的键被覆盖，PATCH 语义）。 */
function writableToColumns(values: ProfileWritableValues): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const map: Record<keyof ProfileWritableValues, keyof ProfileRow> = {
    ui_locale: 'uiLocale',
    ai_locale: 'aiLocale',
    nationality_code: 'nationalityCode',
    current_country_code: 'currentCountryCode',
    current_city: 'currentCity',
    target_city_id: 'targetCityId',
    target_school_id: 'targetSchoolId',
    arrival_date: 'arrivalDate',
    study_level: 'studyLevel',
    program_type: 'programType',
    visa_type: 'visaType',
    visa_status: 'visaStatus',
    accommodation_status: 'accommodationStatus',
    flight_status: 'flightStatus',
    timezone: 'timezone',
    onboarding_stage: 'onboardingStage',
    onboarding_completed_at: 'onboardingCompletedAt',
    extra: 'extra',
  };
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) {
      continue;
    }
    out[map[key as keyof ProfileWritableValues]] = value;
  }
  return out;
}

function rowToMeta(row: typeof schema.profileFieldMeta.$inferSelect): ProfileFieldMetaRecord {
  return {
    user_id: row.userId,
    field_name: row.fieldName,
    source: row.source as ProfileFieldMetaRecord['source'],
    confidence: row.confidence,
    updated_at: row.updatedAt,
    confirmed_at: row.confirmedAt,
    raw_input: row.rawInput,
  };
}

export class PostgresProfileRepository implements ProfileRepository {
  async get(userId: string): Promise<ProfileRecord | null> {
    const db = requireDb();
    const [row] = await db
      .select()
      .from(schema.userProfiles)
      .where(eq(schema.userProfiles.userId, userId))
      .limit(1);
    return row === undefined ? null : rowToProfile(row);
  }

  async ensure(userId: string, at: Date): Promise<ProfileRecord> {
    const existing = await this.get(userId);
    if (existing !== null) {
      return existing;
    }
    const db = requireDb();
    const [row] = await db
      .insert(schema.userProfiles)
      .values({
        userId,
        uiLocale: 'en',
        aiLocale: 'en',
        nationalityCode: null,
        currentCountryCode: null,
        currentCity: null,
        targetCityId: null,
        targetSchoolId: null,
        arrivalDate: null,
        studyLevel: null,
        programType: null,
        visaType: null,
        visaStatus: 'unknown',
        accommodationStatus: 'unknown',
        flightStatus: 'unknown',
        timezone: 'Asia/Shanghai',
        onboardingStage: 0,
        onboardingCompletedAt: null,
        extra: {},
        rowVersion: 1,
        createdAt: at,
        updatedAt: at,
      })
      .returning();
    return rowToProfile(row);
  }

  async update(
    userId: string,
    values: ProfileWritableValues,
    options: { expected_version?: number; at: Date },
  ): Promise<ProfileRecord> {
    const db = requireDb();
    const existing = await this.get(userId);
    if (existing === null) {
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

    const columns = writableToColumns(values);
    const nextRowVersion = existing.row_version + 1;
    const [row] = await db
      .update(schema.userProfiles)
      .set({ ...columns, rowVersion: nextRowVersion, updatedAt: options.at })
      .where(
        and(
          eq(schema.userProfiles.userId, userId),
          eq(schema.userProfiles.rowVersion, existing.row_version),
        ),
      )
      .returning();

    if (row === undefined) {
      throw conflict('Profile was modified by another request.', {
        expected_version: options.expected_version,
        current_version: existing.row_version,
      });
    }
    return rowToProfile(row);
  }

  async listFieldMeta(userId: string): Promise<ProfileFieldMetaRecord[]> {
    const db = requireDb();
    const rows = await db
      .select()
      .from(schema.profileFieldMeta)
      .where(eq(schema.profileFieldMeta.userId, userId))
      .orderBy(schema.profileFieldMeta.fieldName);
    return rows.map(rowToMeta);
  }

  async upsertFieldMeta(entries: ProfileFieldMetaRecord[]): Promise<void> {
    if (entries.length === 0) {
      return;
    }
    const db = requireDb();
    await db
      .insert(schema.profileFieldMeta)
      .values(
        entries.map((entry) => ({
          userId: entry.user_id,
          fieldName: entry.field_name,
          source: entry.source,
          confidence: entry.confidence,
          updatedAt: entry.updated_at,
          confirmedAt: entry.confirmed_at,
          rawInput: entry.raw_input,
        })),
      )
      .onConflictDoUpdate({
        target: [schema.profileFieldMeta.userId, schema.profileFieldMeta.fieldName],
        set: {
          source: sql`excluded.source`,
          confidence: sql`excluded.confidence`,
          updatedAt: sql`excluded.updated_at`,
          confirmedAt: sql`excluded.confirmed_at`,
          rawInput: sql`excluded.raw_input`,
        },
      });
  }
}
