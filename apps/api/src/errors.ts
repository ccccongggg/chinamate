/**
 * 统一错误类型与工厂。
 *
 * 铁律（docs/02 §5.2）：失败必须是 HTTP 状态码 + 统一信封 `{error:{code,message,details?,request_id}}`，
 * 禁止 `200 + {success:false}`。因此 service 层只允许抛 `ApiError`（或 zod 校验错误），
 * HTTP 状态码由 `ERROR_HTTP_STATUS` 统一映射，不在各路由里散落 `res.status(...)`。
 */
import { ERROR_HTTP_STATUS, type ErrorCode } from '@cm/contracts';

/** 业务错误：携带机器可读 code 与结构化 details。 */
export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly details: Record<string, unknown> | undefined;

  constructor(code: ErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.details = details;
  }

  get status(): number {
    return ERROR_HTTP_STATUS[this.code];
  }
}

/** 400：请求体/参数校验失败。 */
export function validationFailed(message: string, details?: Record<string, unknown>): ApiError {
  return new ApiError('VALIDATION_FAILED', message, details);
}

/** 401：无会话或会话过期。 */
export function unauthorized(message = 'A valid session cookie (cm_sid) is required.'): ApiError {
  return new ApiError('UNAUTHORIZED', message);
}

/** 403：访问他人资源。 */
export function forbidden(message = 'You do not have access to this resource.'): ApiError {
  return new ApiError('FORBIDDEN', message);
}

/** 404：资源不存在。 */
export function notFound(message: string, details?: Record<string, unknown>): ApiError {
  return new ApiError('NOT_FOUND', message, details);
}

/** 409：乐观锁冲突（`expected_version` 不匹配）。 */
export function conflict(message: string, details?: Record<string, unknown>): ApiError {
  return new ApiError('CONFLICT', message, details);
}

/** 409：状态机拒绝非法迁移，附 `allowed_actions`。 */
export function illegalTransition(
  message: string,
  details: { allowed_actions: string[]; message_key?: string },
): ApiError {
  return new ApiError('ILLEGAL_TRANSITION', message, details);
}

/** 422：前置任务未完成，但允许显式 override。 */
export function preconditionBlocked(
  message: string,
  details: { blocked_by: string[]; can_override: boolean; message_key?: string },
): ApiError {
  return new ApiError('PRECONDITION_BLOCKED', message, details);
}

/** 422：执行该操作缺少必要档案字段。 */
export function profileIncomplete(message: string, details?: Record<string, unknown>): ApiError {
  return new ApiError('PROFILE_INCOMPLETE', message, details);
}

/** 503：AI 服务不可用（本轮 stub provider 不使用，保留给真实 provider）。 */
export function aiUnavailable(message: string, details?: Record<string, unknown>): ApiError {
  return new ApiError('AI_UNAVAILABLE', message, details);
}

/** 503：数据库/依赖不可用。 */
export function dependencyUnavailable(message: string, details?: Record<string, unknown>): ApiError {
  return new ApiError('DEPENDENCY_UNAVAILABLE', message, details);
}

/** 500：未预期错误（不透传原始堆栈给客户端）。 */
export function internal(message = 'Internal server error.'): ApiError {
  return new ApiError('INTERNAL', message);
}
