'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  NotificationSettings,
  PlanGenerateRequest,
  PostponeRequest,
  ProfilePatch,
  StatusPatch,
  TaskAction,
} from '@cm/contracts';
import { api } from './api-client';
import type {
  CultureListParams,
  NotificationListParams,
  TaskListParams,
} from './api-client';
import {
  invalidatedByProfileChange,
  invalidatedByTaskChange,
  queryKeys,
} from './query-keys';

/** 档案（渐进式采集 + 设置页共用）。 */
export function useProfile() {
  return useQuery({
    queryKey: queryKeys.profile(),
    queryFn: () => api.profile.get(),
  });
}

/** 城市/学校枚举（公开配置）。 */
export function useConfig() {
  return useQuery({
    queryKey: queryKeys.config(),
    queryFn: () => api.config.get(),
    staleTime: 60 * 60_000,
  });
}

/** 当前计划；`null` 表示后端明确没有计划（空态），不是错误。 */
export function usePlan() {
  return useQuery({
    queryKey: queryKeys.plan(),
    queryFn: () => api.plan.current(),
  });
}

export function useTasks(params: TaskListParams = {}) {
  return useQuery({
    queryKey: queryKeys.tasks({
      status: params.status,
      category: params.category,
      priority: undefined,
      sort: params.sort,
      includeExcluded: params.includeExcluded,
      limit: params.limit,
      cursor: params.cursor,
    }),
    queryFn: () => api.tasks.list(params),
  });
}

export function useTask(taskId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.task(taskId ?? ''),
    queryFn: () => api.tasks.get(taskId as string),
    enabled: typeof taskId === 'string' && taskId.length > 0,
  });
}

export function useNotifications(params: NotificationListParams = {}) {
  return useQuery({
    queryKey: queryKeys.notifications({
      category: params.category,
      limit: params.limit,
      cursor: params.cursor,
    }),
    queryFn: () => api.notifications.list(params),
  });
}

/** 未读角标：只取一条，复用 `unread_count`，避免额外端点。 */
export function useUnreadCount() {
  return useQuery({
    queryKey: queryKeys.unreadCount(),
    queryFn: () => api.notifications.list({ limit: 1 }),
    staleTime: 60_000,
    select: (data) => data.unread_count,
  });
}

export function useCultureArticles(params: CultureListParams = {}) {
  return useQuery({
    queryKey: queryKeys.culture(params),
    queryFn: () => api.culture.list(params),
  });
}

export function useCultureArticle(articleId: string | null) {
  return useQuery({
    queryKey: queryKeys.cultureArticle(articleId ?? ''),
    queryFn: () => api.culture.get(articleId as string),
    enabled: typeof articleId === 'string' && articleId.length > 0,
  });
}

/**
 * 助手会话列表。
 *
 * `taskId` 传了就只看该任务下的会话（任务页内追问），不传是全局历史。
 * 不设 `staleTime`：每轮对话后都会 `invalidateQueries`，列表必须立刻反映新会话。
 */
export function useConversations(taskId?: string) {
  return useQuery({
    queryKey: queryKeys.conversationList({ taskId, limit: 10 }),
    queryFn: () => api.assistant.listConversations({ task_id: taskId, limit: 10 }),
  });
}

/** 单个会话的完整回放（点击历史项时才启用）。 */
export function useConversationHistory(conversationId: string | null) {
  return useQuery({
    queryKey: queryKeys.conversation(conversationId ?? ''),
    queryFn: () => api.assistant.getConversation(conversationId as string),
    enabled: typeof conversationId === 'string' && conversationId.length > 0,
  });
}

export interface UpdateTaskInput {
  action: TaskAction;
  status?: StatusPatch['status'];
  expectedVersion: number;
  confirmed?: boolean;
  override?: boolean;
  note?: string | null;
  reason?: string | null;
}

/**
 * 状态变更：只失效与任务相关的 key（详情 / 列表 / 计划 / 通知），不整站刷新。
 * 同时把响应里的最新详情写回缓存，避免详情页闪回旧状态。
 */
export function useUpdateTask(taskId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateTaskInput) => {
      const patch: StatusPatch = {
        action: input.action,
        status: input.status,
        expected_version: input.expectedVersion,
        confirmed: input.confirmed ?? false,
        override: input.override ?? false,
        note: input.note ?? null,
        reason: input.reason ?? null,
      };
      return api.tasks.update(taskId, patch);
    },
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.task(taskId), data.task);
      for (const key of invalidatedByTaskChange(taskId)) {
        void queryClient.invalidateQueries({ queryKey: key });
      }
    },
  });
}

export interface PostponeTaskInput {
  days?: number;
  postponeTo?: string;
  reason?: string | null;
  expectedVersion?: number;
}

export function usePostponeTask(taskId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: PostponeTaskInput) => {
      const request: PostponeRequest = {
        days: input.days,
        postpone_to: input.postponeTo,
        reason: input.reason ?? null,
        expected_version: input.expectedVersion,
      };
      return api.tasks.postpone(taskId, request);
    },
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.task(taskId), data.task);
      for (const key of invalidatedByTaskChange(taskId)) {
        void queryClient.invalidateQueries({ queryKey: key });
      }
    },
  });
}

export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (patch: ProfilePatch) => api.profile.patch(patch),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.profile(), data);
      for (const key of invalidatedByProfileChange()) {
        void queryClient.invalidateQueries({ queryKey: key });
      }
    },
  });
}

export function useGeneratePlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: PlanGenerateRequest) => api.plan.generate(request),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.plan(), data);
      void queryClient.invalidateQueries({ queryKey: queryKeys.taskLists() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.notificationsRoot() });
    },
  });
}

export function useMarkNotification() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; action: 'mark_read' | 'mark_unread' | 'cancel' }) =>
      api.notifications.patch(input.id, input.action),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.notificationsRoot() });
    },
  });
}

export function useSaveNotificationSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: NotificationSettings) => api.notifications.saveSettings(settings),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.notificationSettings(), data);
    },
  });
}

export function useDeleteProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.profile.remove(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.all });
    },
  });
}

/** 会话建立后把全站数据重新取一遍（此时才可能有数据）。 */
export function useRefreshAll() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.all });
  };
}
