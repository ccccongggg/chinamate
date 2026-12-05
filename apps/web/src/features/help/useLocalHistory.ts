'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChatEntry } from './MessageList';

/**
 * 助手会话历史 —— **本地持久化**（localStorage），按任务隔离。
 *
 * 为什么不再走服务端会话表（`/assistant/conversations`）：
 * 助手唯一的回答引擎现在是 `/api/ask`，它返回的是 `ZhihuAnswer`（引用/分歧/护栏/检索 meta），
 * 与 contracts 的 `AssistantStructured` **不同构**。硬塞进服务端会话表只有两条路：
 *   1) 把 `ZhihuAnswer` 削成 `AssistantStructured` → 引用与护栏信息在回放时丢失；
 *   2) 给服务端表加一个自由 JSON 字段 → 契约漂移，zod 校验形同虚设。
 * 两条都会让「历史回放」变成不可信数据，所以历史留在浏览器里，结构就是渲染用的结构。
 *
 * `/assistant/*` 那套接口与 hooks 仍然保留（真实后端模式有价值），
 * P0 待办：把知识层下沉到 `apps/api`，让单一引擎同时服务真实后端，那时历史再回到服务端。
 *
 * 工程约束（都踩过）：
 *   - SSR：模块顶层不碰 `window`，首次读取放在 `useEffect`，避免 hydration mismatch；
 *   - 坏数据：JSON 解析失败 → 清掉该 key 当空历史，绝不让一条脏记录永久卡住页面；
 *   - 配额：`setItem` 抛 QuotaExceededError → 降级为内存态（本次会话可见，刷新即丢），
 *     绝不把用户正在看的对话搞崩；
 *   - 上限：最多 10 条会话（按最近使用淘汰最旧），单条会话最多 40 条消息。
 */

export const HISTORY_STORAGE_KEY = 'cm_assistant_history_v1';

/** 最多保留的会话数。超出后淘汰最久未更新的那条。 */
const MAX_SESSIONS = 10;

/** 单条会话最多保留的消息数（只留最近的，防止单会话无限增长撑爆配额）。 */
const MAX_ENTRIES_PER_SESSION = 40;

/** 历史 chip 标题长度上限（与旧后端行为一致：取首条用户消息截断）。 */
const TITLE_MAX_LENGTH = 24;

/** 一条会话。`taskId === null` 表示自由问答（不绑定任务）。 */
export interface StoredSession {
  id: string;
  taskId: string | null;
  title: string;
  createdAt: string;
  updatedAt: string;
  entries: ChatEntry[];
}

interface StoredPayload {
  version: 1;
  sessions: StoredSession[];
}

/** 标题：首条用户消息，压掉换行与多余空白后截断。 */
export function titleFromEntries(entries: ChatEntry[], fallback: string): string {
  const firstUser = entries.find((entry) => entry.role === 'user');
  const raw = (firstUser?.text ?? '').replace(/\s+/g, ' ').trim();
  if (raw.length === 0) return fallback;
  if (raw.length <= TITLE_MAX_LENGTH) return raw;
  return `${raw.slice(0, TITLE_MAX_LENGTH)}…`;
}

function isChatEntry(value: unknown): value is ChatEntry {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Record<string, unknown>;
  if (entry.kind === 'zhihu') {
    // 只校验「渲染必需」的字段：答案本身是服务端产物，形状由 /api/ask 保证。
    return entry.role === 'assistant' && typeof entry.text === 'string' && typeof entry.answer === 'object';
  }
  if (entry.kind === 'zhihu-degraded') {
    // 降级条目：`result` 是纯数据（hits / degraded / reason / 风险 / 官方入口），
    // 形状由 `fallbackSearch` 保证，这里只校验它确实是个对象。
    return (
      entry.role === 'assistant' &&
      typeof entry.id === 'string' &&
      typeof entry.text === 'string' &&
      typeof entry.result === 'object' &&
      entry.result !== null
    );
  }
  if (entry.kind === 'text') {
    return (
      (entry.role === 'user' || entry.role === 'assistant') &&
      typeof entry.id === 'string' &&
      typeof entry.text === 'string'
    );
  }
  return false;
}

function isStoredSession(value: unknown): value is StoredSession {
  if (typeof value !== 'object' || value === null) return false;
  const session = value as Record<string, unknown>;
  if (typeof session.id !== 'string' || typeof session.title !== 'string') return false;
  if (typeof session.updatedAt !== 'string') return false;
  if (!Array.isArray(session.entries)) return false;
  return session.entries.every(isChatEntry);
}

/**
 * 读取并按「最近更新」排序、截断到上限。
 * `corrupted` 用于告诉 UI「历史读不出来了，已经重置」——静默吞掉会让用户
 * 以为自己的对话凭空消失，比给一句提示更糟。
 */
function readSessions(): { sessions: StoredSession[]; corrupted: boolean } {
  if (typeof window === 'undefined') return { sessions: [], corrupted: false };
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
  } catch {
    return { sessions: [], corrupted: false };
  }
  if (raw === null || raw.length === 0) return { sessions: [], corrupted: false };

  try {
    const parsed = JSON.parse(raw) as unknown;
    const sessions = (parsed as Partial<StoredPayload>)?.sessions;
    if (!Array.isArray(sessions)) throw new Error('malformed payload');
    return {
      sessions: sessions
        .filter(isStoredSession)
        .map((session) => ({ ...session, taskId: session.taskId ?? null }))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, MAX_SESSIONS),
      corrupted: false,
    };
  } catch (error) {
    console.warn('[assistant] 本地历史数据损坏，已重置', error);
    try {
      window.localStorage.removeItem(HISTORY_STORAGE_KEY);
    } catch {
      // 连移除都失败（隐私模式 / 被策略锁）→ 当作没有历史，不抛给 UI。
    }
    return { sessions: [], corrupted: true };
  }
}

/** 写入；返回 `false` 表示降级为内存态（配额满 / 隐私模式）。 */
function writeSessions(sessions: StoredSession[]): boolean {
  if (typeof window === 'undefined') return false;
  const payload: StoredPayload = { version: 1, sessions };
  try {
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch (error) {
    console.warn('[assistant] 本地历史写入失败，降级为内存态', error);
    return false;
  }
}

/** 去重 + 按 updatedAt 排序 + 截断，写入与内存态共用同一套规则。 */
function normalize(sessions: StoredSession[]): StoredSession[] {
  const byId = new Map<string, StoredSession>();
  for (const session of sessions) byId.set(session.id, session);
  return [...byId.values()]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, MAX_SESSIONS);
}

export interface LocalHistory {
  /** localStorage 是否已读取完成（SSR 首帧为 false，避免「闪一下空历史」）。 */
  ready: boolean;
  /** 当前任务（或自由问答）下的会话，按最近更新倒序。 */
  sessions: StoredSession[];
  /** 新建 / 更新一条会话（同一个 id 覆盖）。 */
  saveSession: (sessionId: string, entries: ChatEntry[], fallbackTitle: string) => void;
  /** 删除一条会话。 */
  removeSession: (sessionId: string) => void;
  /** 本地历史读不出来（数据损坏，已重置）时为 true —— UI 给一句提示，不要静默。 */
  corrupted: boolean;
}

/**
 * @param taskId 任务上下文；`undefined` 表示自由问答。历史按它分组，
 *               避免「在签证任务里聊的内容」出现在首页浮窗里。
 */
export function useLocalHistory(taskId?: string): LocalHistory {
  const [sessions, setSessions] = useState<StoredSession[]>([]);
  const [ready, setReady] = useState(false);
  const [corrupted, setCorrupted] = useState(false);
  /** 当前会话列表的镜像：让写入逻辑读到最新值，不必依赖 setState 的 updater 副作用。 */
  const latest = useRef<StoredSession[]>([]);
  const group = taskId ?? null;

  useEffect(() => {
    const stored = readSessions();
    latest.current = stored.sessions;
    setSessions(stored.sessions);
    setCorrupted(stored.corrupted);
    setReady(true);
  }, []);

  /** 乐观更新：内存态立即生效；持久化失败只丢「下次打开」，当前这页照常可用。 */
  const commit = useCallback((next: StoredSession[]) => {
    latest.current = next;
    setSessions(next);
    writeSessions(next);
  }, []);

  const saveSession = useCallback(
    (sessionId: string, entries: ChatEntry[], fallbackTitle: string) => {
      // 只有用户说过话才算一条会话 —— 否则重试/空发送会造出一堆空条目。
      if (!entries.some((entry) => entry.role === 'user')) return;
      const now = new Date().toISOString();
      const previous = latest.current;
      const existing = previous.find((session) => session.id === sessionId);
      const next: StoredSession = {
        id: sessionId,
        taskId: group,
        title: titleFromEntries(entries, fallbackTitle),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        entries: entries.slice(-MAX_ENTRIES_PER_SESSION),
      };
      commit(normalize([next, ...previous.filter((session) => session.id !== sessionId)]));
    },
    [commit, group],
  );

  const removeSession = useCallback(
    (sessionId: string) => {
      commit(latest.current.filter((session) => session.id !== sessionId));
    },
    [commit],
  );

  const taskSessions = useMemo(
    () => sessions.filter((session) => session.taskId === group),
    [group, sessions],
  );

  return { ready, sessions: taskSessions, saveSession, removeSession, corrupted };
}
