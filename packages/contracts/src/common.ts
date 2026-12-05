/**
 * 通用基础 schema：语言、标识、时间、分页。
 *
 * 约定（见 docs/02 架构 §5.1）：
 * - 时间点一律 ISO 8601 UTC 字符串（含 `Z`），如 `2027-08-20T00:00:00.000Z`
 * - 纯日期一律 `YYYY-MM-DD`（有语义的日期，不转 UTC），如 `arrival_date`
 * - 不在此处做任何业务判断，只做形状与格式校验
 */
import { z } from 'zod';

/** 界面语言 / AI 语言。EN 为源语言，ZH 为辅助语言（ADR-010）。 */
export const LocaleSchema = z.enum(['en', 'zh']);
export type Locale = z.infer<typeof LocaleSchema>;

/** 通用短标识：task_id（T01）、city_id（beijing）、user_task_id（ut_xxx）等。 */
export const IdSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9._:-]+$/, 'id must be alphanumeric with . _ : - only');
export type Id = z.infer<typeof IdSchema>;

/** 纯日期 `YYYY-MM-DD`（含月份/日期基本合法性校验，不做时区换算）。 */
export const ISODateSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, 'must be a valid YYYY-MM-DD date');
export type ISODate = z.infer<typeof ISODateSchema>;

/** 时间点 ISO 8601（必须带时区，推荐 `Z`）。 */
export const ISODateTimeSchema = z
  .string()
  .regex(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/,
    'must be an ISO 8601 datetime with timezone, e.g. 2027-08-20T00:00:00.000Z',
  );
export type ISODateTime = z.infer<typeof ISODateTimeSchema>;

/** 24 小时制本地时间 `HH:mm`（免打扰时段用）。 */
export const TimeOfDaySchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'must be HH:mm (24h)');
export type TimeOfDay = z.infer<typeof TimeOfDaySchema>;

/** 可空日期：`null` 表示"用户明确表示还没有/不确定"，与"字段缺失"语义不同。 */
export const NullableISODateSchema = ISODateSchema.nullable();

/** 可空时间点。 */
export const NullableISODateTimeSchema = ISODateTimeSchema.nullable();

/** 分页参数（游标分页，不用 offset，避免深翻页）。 */
export const PaginationSchema = z.object({
  limit: z.number().int().min(1).max(100).default(20),
  cursor: z.string().min(1).max(512).nullish(),
});
export type Pagination = z.infer<typeof PaginationSchema>;

/** 列表响应通用外壳：`{ items, next_cursor }`。 */
export const PaginatedResponseSchema = <T extends z.ZodType>(item: T) =>
  z.object({
    items: z.array(item),
    next_cursor: z.string().nullable().default(null),
  });

/** 两字母国家码（ISO 3166-1 alpha-2，大写）。 */
export const CountryCodeSchema = z
  .string()
  .length(2)
  .regex(/^[A-Z]{2}$/, 'must be ISO 3166-1 alpha-2 uppercase, e.g. NG');
export type CountryCode = z.infer<typeof CountryCodeSchema>;

/**
 * 对外可点击链接：**只允许 http/https**。
 *
 * 不用 `z.string().url()`：它按 URL 构造器校验，会放过 `javascript:`、`ftp:` 等协议，
 * 而官方来源链接会被直接渲染成 `<a href>`，必须在此处物理拦住（XSS 最小面）。
 */
export const HttpUrlSchema = z
  .string()
  .min(8)
  .max(2048)
  .regex(/^https?:\/\/[^\s]+$/i, 'must be an http(s) URL');
export type HttpUrl = z.infer<typeof HttpUrlSchema>;
