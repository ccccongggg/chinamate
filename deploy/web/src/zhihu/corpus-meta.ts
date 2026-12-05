/**
 * 语料规模的**单一事实来源**。
 *
 * 为什么要有这个文件：语料条数以前散落在三处硬编码——
 * - `scripts/zhihu-eval/cases.ts` 里断言 `corpus === 52`；
 * - `apps/web/test/zhihu-retrieve.test.ts` 里断言 `CORPUS.length === 52`；
 * - CI 与评估报告里又各自写了一遍「52」。
 *
 * 明天扩充语料时，**只改这一处**；忘了改这里，CI 会立刻红
 * （`CORPUS.length !== EXPECTED_CORPUS_DOCS`），而不是让「语料变了」这件事
 * 悄悄溜过评估集。
 *
 * 本文件**不得** import `dataset.json` / `retrieve.ts`：
 * 它同时被客户端（兜底检索）与评估集引用，必须保持零依赖、可进浏览器 bundle。
 */

/** 进入检索集的语料条数（`dataset.json` 里 `relevance >= 2` 的部分）。 */
export const EXPECTED_CORPUS_DOCS = 53;

/** 客户端轻量索引（`index.json`）的条数：与检索集同源，理论上应当相等。 */
export const EXPECTED_INDEX_DOCS = 53;

/**
 * 语料扩充后要同步更新的地方（防止「只改了一半」）：
 * 1. 本文件的两个常量；
 * 2. `apps/web/src/zhihu/index.json`（客户端索引，用 `pnpm collect:zhihu` 重新生成）；
 * 3. `apps/web/src/zhihu/dataset.json`（全文语料，服务端用）。
 */
export const CORPUS_META_NOTES = {
  corpus: EXPECTED_CORPUS_DOCS,
  index: EXPECTED_INDEX_DOCS,
} as const;
