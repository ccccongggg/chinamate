/**
 * React Query key 工厂 —— 全站唯一出口。
 *
 * 铁律（WEB 状态一致性）：任务状态只从这里读，任何组件都不得手写字符串 key，
 * 否则 `invalidateQueries` 会漏失效，出现「详情改了首页没变」。
 */
export interface TaskListFilters {
  status?: string;
  category?: string;
  priority?: string;
  sort?: 'priority' | 'due' | 'created';
  includeExcluded?: boolean;
  limit?: number;
  cursor?: string;
}

export interface NotificationListFilters {
  category?: string;
  limit?: number;
  cursor?: string;
}

export interface CultureListFilters {
  category?: string;
  cityId?: string;
  relatedTaskId?: string;
  limit?: number;
}

export interface ConversationListFilters {
  /** 只看某个任务下的会话（任务页内追问）。 */
  taskId?: string;
  limit?: number;
}

const TASKS_ROOT = ['cm', 'tasks'] as const;
const NOTIFICATIONS_ROOT = ['cm', 'notifications'] as const;
const CULTURE_ROOT = ['cm', 'culture'] as const;
const CONVERSATIONS_ROOT = ['cm', 'assistant', 'conversations'] as const;

export const queryKeys = {
  all: ['cm'] as const,

  profile: () => ['cm', 'profile'] as const,
  config: () => ['cm', 'config'] as const,
  plan: () => ['cm', 'plan'] as const,

  taskLists: () => TASKS_ROOT,
  tasks: (filters: TaskListFilters = {}) =>
    [
      ...TASKS_ROOT,
      'list',
      {
        status: filters.status ?? null,
        category: filters.category ?? null,
        priority: filters.priority ?? null,
        sort: filters.sort ?? 'priority',
        includeExcluded: filters.includeExcluded ?? false,
        limit: filters.limit ?? 50,
        cursor: filters.cursor ?? null,
      },
    ] as const,
  task: (taskId: string) => [...TASKS_ROOT, 'detail', taskId] as const,

  notificationsRoot: () => NOTIFICATIONS_ROOT,
  notifications: (filters: NotificationListFilters = {}) =>
    [
      ...NOTIFICATIONS_ROOT,
      'list',
      {
        category: filters.category ?? null,
        limit: filters.limit ?? 20,
        cursor: filters.cursor ?? null,
      },
    ] as const,
  unreadCount: () => [...NOTIFICATIONS_ROOT, 'unread'] as const,
  notificationSettings: () => [...NOTIFICATIONS_ROOT, 'settings'] as const,

  cultureLists: () => CULTURE_ROOT,
  culture: (filters: CultureListFilters = {}) =>
    [
      ...CULTURE_ROOT,
      'list',
      {
        category: filters.category ?? null,
        cityId: filters.cityId ?? null,
        relatedTaskId: filters.relatedTaskId ?? null,
        limit: filters.limit ?? 20,
      },
    ] as const,
  cultureArticle: (articleId: string) => [...CULTURE_ROOT, 'detail', articleId] as const,

  conversation: (conversationId: string) => ['cm', 'assistant', 'conversation', conversationId] as const,
  conversationLists: () => CONVERSATIONS_ROOT,
  conversationList: (filters: ConversationListFilters = {}) =>
    [
      ...CONVERSATIONS_ROOT,
      'list',
      { taskId: filters.taskId ?? null, limit: filters.limit ?? 10 },
    ] as const,
} as const;

/**
 * 一次状态变更后需要失效的范围。
 * 只失效与任务状态相关的 key：详情、列表、计划、通知（未读数会变），不整站刷新。
 */
export function invalidatedByTaskChange(taskId: string): readonly (readonly unknown[])[] {
  return [
    queryKeys.task(taskId),
    queryKeys.taskLists(),
    queryKeys.plan(),
    queryKeys.notificationsRoot(),
  ];
}

/** 档案变更（例如抵达日期）会改变计划与排期。 */
export function invalidatedByProfileChange(): readonly (readonly unknown[])[] {
  return [queryKeys.profile(), queryKeys.plan(), queryKeys.taskLists(), queryKeys.all];
}
