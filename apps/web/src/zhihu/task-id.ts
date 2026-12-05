/**
 * 任务 id 归一化（知识层 ↔ 产品层）。
 *
 * 三处 id 长得不一样，混用会静默查不到内容（页面空白、不报错，最难排查）：
 *   - 知识层（`curation.ts` / `index.json`）的键：`ut_03`；
 *   - 契约 `Task.id`（路由用，`/tasks/ut_03`）：`ut_03`；
 *   - 演示数据 `DemoTask.task_id`（历史字段，去掉前缀）：`03`。
 *
 * 因此所有「拿产品里的任务去查知识层」的调用点都必须先过这个函数，
 * 而不是各自写 `startsWith('ut_')` 判断。
 *
 * 只认得出编号形式；其它形态（slug、空串、显式 null）一律返回 `null`，
 * 由调用方走「知识库没覆盖」的空白态 —— 猜一个 id 出来引用到别的任务是更糟的错。
 */
export function toKnowledgeTaskId(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  if (/^ut_\d+$/i.test(trimmed)) return trimmed.toLowerCase();
  if (/^\d+$/.test(trimmed)) return `ut_${trimmed.padStart(2, '0')}`;
  return null;
}
