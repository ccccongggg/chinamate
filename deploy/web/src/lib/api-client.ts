import {
  AssistantMessageSchema,
  ConfigResponseSchema,
  ConversationCreateResponseSchema,
  ConversationHistoryResponseSchema,
  ConversationListResponseSchema,
  ConversationSchema,
  CultureArticleSchema,
  CultureArticleSummarySchema,
  NotificationListResponseSchema,
  NotificationSettingsSchema,
  PlanGenerateRequestSchema,
  PlanResponseSchema,
  PostponeRequestSchema,
  ProfilePatchSchema,
  ProfileResponseSchema,
  StatusPatchSchema,
  TaskDetailSchema,
  TaskListResponseSchema,
  TaskUpdateResponseSchema,
  PostponeResponseSchema,
} from '@cm/contracts';
import type {
  AssistantMessage,
  ConfigResponse,
  Conversation,
  ConversationHistoryResponse,
  ConversationListResponse,
  CultureArticle,
  CultureArticleSummary,
  MessageRequest,
  NotificationSettings,
  /** 避免与 DOM 全局 `Notification` 同名冲突，这里显式改别名。 */
  Notification as ContractNotification,
  PlanGenerateRequest,
  PlanResponse,
  PostponeRequest,
  PostponeResponse,
  ProfilePatch,
  ProfileResponse,
  StatusPatch,
  TaskDetail,
  TaskListResponse,
  TaskUpdateResponse,
} from '@cm/contracts';
import { z } from 'zod';
import {
  ApiClientError,
  contractMismatch,
  createRequestId,
  isNotFound,
  requestJson,
  toQuery,
} from './fetcher';
import type { RequestOptions } from './fetcher';

/**
 * `POST /session` 的响应没有进入 `@cm/contracts`（会话是传输层概念，不属于业务 DTO）。
 * 这里用宽松 schema + passthrough，只关心「有没有建立起来」。
 */
const SessionResponseSchema = z
  .object({
    user_id: z.string().optional(),
    session_id: z.string().optional(),
    expires_at: z.string().optional(),
  })
  .passthrough();
export type SessionResponse = z.infer<typeof SessionResponseSchema>;

const CultureListResponseSchema = z.object({
  items: z.array(CultureArticleSummarySchema),
  next_cursor: z.string().nullable().default(null),
});

function parseOrThrow<T>(path: string, schema: z.ZodType<T>, payload: unknown): T {
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || '<root>'}: ${issue.message}`)
      .join('; ');
    return contractMismatch(path, issues);
  }
  return parsed.data;
}

async function requestParsed<T>(
  path: string,
  schema: z.ZodType<T>,
  options?: RequestOptions,
): Promise<T> {
  const payload = await requestJson(path, options);
  return parseOrThrow(path, schema, payload);
}

function parseBody<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new ApiClientError('Invalid request body', {
      status: 0,
      code: 'VALIDATION_FAILED',
      details: { issues: parsed.error.issues },
    });
  }
  return parsed.data;
}

export interface TaskListParams {
  status?: string;
  category?: string;
  stage?: string;
  sort?: 'priority' | 'due' | 'created';
  includeExcluded?: boolean;
  limit?: number;
  cursor?: string;
}

export interface NotificationListParams {
  category?: string;
  status?: string;
  limit?: number;
  cursor?: string;
}

export interface CultureListParams {
  category?: string;
  cityId?: string;
  relatedTaskId?: string;
  limit?: number;
  cursor?: string;
}

/** 所有后端调用都经过这里；UI 不直接 fetch。 */
export const api = {
  session: {
    /** 静默建立匿名会话（后端按 cookie 幂等）。 */
    create: (): Promise<SessionResponse> =>
      requestParsed('/session', SessionResponseSchema, { method: 'POST', body: {} }),
  },

  profile: {
    get: (): Promise<ProfileResponse> => requestParsed('/profile', ProfileResponseSchema),
    patch: (patch: ProfilePatch): Promise<ProfileResponse> =>
      requestParsed('/profile', ProfileResponseSchema, {
        method: 'PATCH',
        body: parseBody(ProfilePatchSchema, patch),
      }),
    remove: async (): Promise<void> => {
      await requestJson('/profile', { method: 'DELETE' });
    },
  },

  config: {
    get: (): Promise<ConfigResponse> => requestParsed('/config', ConfigResponseSchema),
  },

  plan: {
    /** 没有计划时后端返回 404，这里归一为 `null`（属于空态，不是错误）。 */
    current: async (): Promise<PlanResponse | null> => {
      try {
        return await requestParsed('/plans/current', PlanResponseSchema);
      } catch (error) {
        if (isNotFound(error)) return null;
        throw error;
      }
    },
    generate: (request: PlanGenerateRequest): Promise<PlanResponse> =>
      requestParsed('/plans/generate', PlanResponseSchema, {
        method: 'POST',
        body: parseBody(PlanGenerateRequestSchema, request),
        headers: { 'idempotency-key': createRequestId() },
      }),
  },

  tasks: {
    list: (params: TaskListParams = {}): Promise<TaskListResponse> =>
      requestParsed(
        `/tasks${toQuery({
          status: params.status,
          category: params.category,
          stage: params.stage,
          sort: params.sort ?? 'priority',
          include_excluded: params.includeExcluded ? true : undefined,
          limit: params.limit ?? 50,
          cursor: params.cursor,
        })}`,
        TaskListResponseSchema,
      ),
    get: (taskId: string): Promise<TaskDetail> =>
      requestParsed(`/tasks/${encodeURIComponent(taskId)}`, TaskDetailSchema),
    update: (taskId: string, patch: StatusPatch): Promise<TaskUpdateResponse> =>
      requestParsed(`/tasks/${encodeURIComponent(taskId)}`, TaskUpdateResponseSchema, {
        method: 'PATCH',
        body: parseBody(StatusPatchSchema, patch),
      }),
    postpone: (taskId: string, request: PostponeRequest): Promise<PostponeResponse> =>
      requestParsed(`/tasks/${encodeURIComponent(taskId)}/postpone`, PostponeResponseSchema, {
        method: 'POST',
        body: parseBody(PostponeRequestSchema, request),
        headers: { 'idempotency-key': createRequestId() },
      }),
  },

  notifications: {
    list: (params: NotificationListParams = {}): Promise<{
      items: ContractNotification[];
      next_cursor: string | null;
      unread_count: number;
    }> =>
      requestParsed(
        `/notifications${toQuery({
          category: params.category,
          status: params.status,
          limit: params.limit ?? 20,
          cursor: params.cursor,
        })}`,
        NotificationListResponseSchema,
      ),
    /** 已读/未读/取消：响应体不是 UI 需要的形状，写操作只需成功与否。 */
    patch: async (
      notificationId: string,
      action: 'mark_read' | 'mark_unread' | 'cancel',
    ): Promise<void> => {
      await requestJson(`/notifications/${encodeURIComponent(notificationId)}`, {
        method: 'PATCH',
        body: { action },
      });
    },
    saveSettings: (settings: NotificationSettings): Promise<NotificationSettings> =>
      requestParsed('/notifications/settings', NotificationSettingsSchema, {
        method: 'POST',
        body: parseBody(NotificationSettingsSchema, settings),
      }),
  },

  culture: {
    list: (params: CultureListParams = {}): Promise<{
      items: CultureArticleSummary[];
      next_cursor: string | null;
    }> =>
      requestParsed(
        `/culture/articles${toQuery({
          category: params.category,
          city_id: params.cityId,
          related_task_id: params.relatedTaskId,
          limit: params.limit ?? 20,
          cursor: params.cursor,
        })}`,
        CultureListResponseSchema,
      ),
    get: (articleId: string): Promise<CultureArticle> =>
      requestParsed(`/culture/articles/${encodeURIComponent(articleId)}`, CultureArticleSchema),
  },

  assistant: {
    createConversation: (input: {
      mode: 'free_qa' | 'task_assist' | 'translate';
      task_id?: string;
      ai_locale?: 'en' | 'zh';
    }): Promise<Conversation> =>
      requestParsed('/assistant/conversations', ConversationCreateResponseSchema, {
        method: 'POST',
        body: input,
      }).then((response) => response.conversation),
    /** 会话列表（按最近消息倒序）。`task_id` 用于任务页只看该任务下的会话。 */
    listConversations: (
      params: { task_id?: string; limit?: number } = {},
    ): Promise<ConversationListResponse> =>
      requestParsed(
        `/assistant/conversations${toQuery({ task_id: params.task_id, limit: params.limit })}`,
        ConversationListResponseSchema,
      ),
    getConversation: (conversationId: string, limit?: number): Promise<ConversationHistoryResponse> =>
      requestParsed(
        `/assistant/conversations/${encodeURIComponent(conversationId)}${toQuery({ limit })}`,
        ConversationHistoryResponseSchema,
      ),
    send: (message: MessageRequest): Promise<AssistantMessage> =>
      requestParsed('/assistant/message', AssistantMessageSchema, {
        method: 'POST',
        body: message,
      }),
  },
};
