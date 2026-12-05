/**
 * 纯计算日期工具。
 *
 * 刻意**不创建 `Date` 对象**（架构文档 §11.1 禁止 `new Date()`）：
 * 日期先转成「自 epoch 起的天数」整数再运算，避免时区与夏令时带来的不确定性。
 * 只使用 `Date.UTC(...)` 这个纯静态函数（不读当前时间）做年月日 → 天数的换算。
 */

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    return isLeapYear(year) ? 29 : 28;
  }
  return DAYS_IN_MONTH[month - 1] ?? 0;
}

function pad(value: number, length: number): string {
  return String(value).padStart(length, '0');
}

/**
 * 解析 `YYYY-MM-DD` 为「自 epoch 起的天数」。
 *
 * @param value 待解析字符串
 * @returns 天数；非法输入返回 `null`（调用方按"无日期"处理，不抛错）
 */
export function parseDateOnly(value: string | null | undefined): number | null {
  if (typeof value !== 'string') {
    return null;
  }
  const matched = DATE_ONLY_PATTERN.exec(value);
  if (matched === null) {
    return null;
  }
  const year = Number(matched[1]);
  const month = Number(matched[2]);
  const day = Number(matched[3]);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    return null;
  }
  return Math.floor(Date.UTC(year, month - 1, day) / MS_PER_DAY);
}

/**
 * 把「自 epoch 起的天数」格式化为 `YYYY-MM-DD`。
 *
 * 使用 Howard Hinnant 的 civil_from_days 算法，避免构造 `Date` 对象。
 */
export function formatDateOnly(dayNumber: number): string {
  const z = Math.trunc(dayNumber) + 719_468;
  const era = Math.floor(z / 146_097);
  const dayOfEra = z - era * 146_097;
  const yearOfEra = Math.floor(
    (dayOfEra - Math.floor(dayOfEra / 1_460) + Math.floor(dayOfEra / 36_524) - Math.floor(dayOfEra / 146_096)) / 365,
  );
  const year = yearOfEra + era * 400;
  const dayOfYear = dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const monthPrime = Math.floor((5 * dayOfYear + 2) / 153);
  const day = dayOfYear - Math.floor((153 * monthPrime + 2) / 5) + 1;
  const month = monthPrime < 10 ? monthPrime + 3 : monthPrime - 9;
  const calendarYear = month <= 2 ? year + 1 : year;
  return `${pad(calendarYear, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}

/**
 * 在 `YYYY-MM-DD` 上加减天数。
 *
 * @param date 基准日期；非法时返回 `''`
 * @param days 偏移天数（可为负）
 */
export function addDays(date: string, days: number): string {
  const dayNumber = parseDateOnly(date);
  if (dayNumber === null) {
    return '';
  }
  return formatDateOnly(dayNumber + Math.trunc(days));
}

/**
 * 计算两个 `YYYY-MM-DD` 之间的天数差（`later - earlier`）。
 *
 * @returns 天数差；任一非法返回 `null`
 */
export function diffDays(later: string | null, earlier: string | null): number | null {
  const laterDay = parseDateOnly(later);
  const earlierDay = parseDateOnly(earlier);
  if (laterDay === null || earlierDay === null) {
    return null;
  }
  return laterDay - earlierDay;
}

/** 是否合法的 `YYYY-MM-DD`。 */
export function isDateOnly(value: unknown): value is string {
  return typeof value === 'string' && parseDateOnly(value) !== null;
}

/**
 * 把注入的「现在」归一化成 `YYYY-MM-DD`。
 *
 * 字符串按其 UTC 日期前缀取值（`2027-07-01T23:00:00+08:00` → `2027-07-01`）；
 * `Date` 按其 UTC 日期取值。不读取系统时间。
 */
export function todayFromNow(now: string | Date): string {
  if (now instanceof Date) {
    const iso = now.toISOString();
    const day = parseDateOnly(iso.slice(0, 10));
    return day === null ? '' : formatDateOnly(day);
  }
  const normalized = now.trim();
  if (parseDateOnly(normalized) !== null) {
    return normalized;
  }
  const day = parseDateOnly(normalized.slice(0, 10));
  return day === null ? '' : formatDateOnly(day);
}

/** 取两个日期中较晚的一个（用于夹紧）。 */
export function maxDate(a: string | null, b: string | null): string | null {
  if (a === null) {
    return b;
  }
  if (b === null) {
    return a;
  }
  return parseDateOnly(a)! >= parseDateOnly(b)! ? a : b;
}
