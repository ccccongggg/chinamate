import index from './index.json';
import type { ZhihuDocIndex } from './types';

/**
 * 客户端知识层：只读轻量索引（标题/作者/赞同/摘要），不把 200KB 全文打进浏览器。
 * 全文检索在服务端 `/api/ask` 里做。
 */

export const CLIENT_DOCS = index.docs as unknown as ZhihuDocIndex[];

export const CLIENT_TOPICS = index.topics as Record<
  string,
  { zh: string; en: string; task_ids: string[]; collected: number }
>;

export const CLIENT_META = index.meta as {
  generated_at: string;
  provider: string;
  docs: number;
  full_docs: number;
  topics: number;
};

export function docsForTaskClient(taskId: string): ZhihuDocIndex[] {
  return CLIENT_DOCS.filter((doc) => doc.task_ids.includes(taskId));
}

/** 证据库页面的本地筛选：标题 + 作者 + 摘要 + 主题词。 */
export function filterDocs(query: string, topic: string | null): ZhihuDocIndex[] {
  const trimmed = query.trim().toLowerCase();
  return CLIENT_DOCS.filter((doc) => {
    if (topic && !doc.topics.includes(topic)) return false;
    if (trimmed.length === 0) return true;
    const haystack = `${doc.title} ${doc.author} ${doc.excerpt}`.toLowerCase();
    return haystack.includes(trimmed);
  });
}

export function topicLabel(topic: string, locale: 'zh' | 'en'): string {
  const entry = CLIENT_TOPICS[topic];
  if (!entry) return topic;
  return locale === 'zh' ? entry.zh : entry.en;
}

export const CLIENT_STATS = {
  docs: CLIENT_DOCS.length,
  authors: new Set(CLIENT_DOCS.map((doc) => doc.author)).size,
  topics: Object.keys(CLIENT_TOPICS).length,
  answers: CLIENT_DOCS.filter((doc) => doc.content_type === 'Answer').length,
  articles: CLIENT_DOCS.filter((doc) => doc.content_type === 'Article').length,
};
