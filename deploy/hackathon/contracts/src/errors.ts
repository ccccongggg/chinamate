/**
 * 错误码与统一错误信封。
 *
 * 铁律（docs/02 §5.2）：失败必须是 HTTP 状态码 + 统一信封，禁止 `200 + {success:false}`。
 * 信封形状：`{ error: { code, message, details?, request_id } }`
 */
import { z } from 'zod';

/**
 * 机器可读错误码。
 *
 * 前 9 个为本轮协同契约冻结集合（team-lead 任务卡）。
 * 后 3 个来自 docs/02 §5.2 的端点级约定，若不纳入契约，API 层只能自造字符串码，
 * 前端无法统一处理，故一并固化。
 */
export const ErrorCode = z.enum([
  'VALIDATION_FAILED',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'ILLEGAL_TRANSITION',
  'PRECONDITION_BLOCKED',
  'RATE_LIMITED',
  'INTERNAL',
  // ---- docs/02 §5.2 补充（逐条保留，避免 API 自造码） ----
  'PROFILE_INCOMPLETE',
  'AI_UNAVAILABLE',
  'DEPENDENCY_UNAVAILABLE',
]);
export type ErrorCode = z.infer<typeof ErrorCode>;

/** 错误码 → HTTP 状态码映射（服务端唯一来源，前端也可用于兜底文案分支）。 */
export const ERROR_HTTP_STATUS: Readonly<Record<ErrorCode, number>> = Object.freeze({
  VALIDATION_FAILED: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  ILLEGAL_TRANSITION: 409,
  PRECONDITION_BLOCKED: 422,
  PROFILE_INCOMPLETE: 422,
  RATE_LIMITED: 429,
  AI_UNAVAILABLE: 503,
  DEPENDENCY_UNAVAILABLE: 503,
  INTERNAL: 500,
});

/** 错误详情：结构化附加信息（如 `{blocked_by:["T04"], can_override:true}`）。 */
export const ErrorDetailsSchema = z.record(z.string(), z.unknown());
export type ErrorDetails = z.infer<typeof ErrorDetailsSchema>;

/** 单个错误体。 */
export const ApiErrorSchema = z.object({
  code: ErrorCode,
  /** 面向开发者的英文说明；面向用户的文案由前端按 code + i18n key 决定。 */
  message: z.string().min(1),
  details: ErrorDetailsSchema.optional(),
  request_id: z.string().min(1),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

/** 完整错误响应信封。所有非 2xx 响应必须符合此形状。 */
export const ErrorEnvelopeSchema = z.object({ error: ApiErrorSchema });
export type ErrorEnvelope = z.infer<typeof ErrorEnvelopeSchema>;

/** zod 校验失败的 `details.issues[]` 单条（给表单做行内报错用）。 */
export const ValidationIssueSchema = z.object({
  path: z.array(z.union([z.string(), z.number()])),
  code: z.string(),
  message: z.string(),
});
export type ValidationIssue = z.infer<typeof ValidationIssueSchema>;

/** 取某个错误码对应的 HTTP 状态码。 */
export function httpStatusForErrorCode(code: ErrorCode): number {
  return ERROR_HTTP_STATUS[code];
}
