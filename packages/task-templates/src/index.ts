import type { Stage, TaskCategory, TemplateV1 } from '@cm/rule-engine';
import { parseTemplate } from '@cm/rule-engine';

import { T01 } from './templates/T01';
import { T02 } from './templates/T02';
import { T03 } from './templates/T03';
import { T04 } from './templates/T04';
import { T05 } from './templates/T05';
import { T06 } from './templates/T06';
import { T07 } from './templates/T07';
import { T08 } from './templates/T08';
import { T09 } from './templates/T09';
import { T10 } from './templates/T10';
import { T11 } from './templates/T11';

export { T01, T02, T03, T04, T05, T06, T07, T08, T09, T10, T11 };

/**
 * 第一批任务库 V1.0（PRD §7 的 11 个任务模板）。
 *
 * 顺序即"模板定义顺序"，被 `evaluatePlan` 用作优先级打分的**稳定 tie-break**，
 * 因此不要随意调整数组顺序（会改变同一档案下的任务排序）。
 */
export const TEMPLATES: readonly TemplateV1[] = Object.freeze([
  T01,
  T02,
  T03,
  T04,
  T05,
  T06,
  T07,
  T08,
  T09,
  T10,
  T11,
]);

/** 按 `template_id` 取模板（`Map` 便于 O(1) 查找与快照）。 */
export const TEMPLATE_REGISTRY: ReadonlyMap<string, TemplateV1> = new Map(
  TEMPLATES.map((template) => [template.template_id, template]),
);

/** 全部任务编号。 */
export const TEMPLATE_IDS: readonly string[] = TEMPLATES.map((template) => template.template_id);

/** 取单个模板；不存在返回 `undefined`（调用方决定是 404 还是降级）。 */
export function getTemplate(templateId: string): TemplateV1 | undefined {
  return TEMPLATE_REGISTRY.get(templateId);
}

/** 只返回 `status !== 'retired'` 的模板（生成计划时使用）。 */
export function listActiveTemplates(): TemplateV1[] {
  return TEMPLATES.filter((template) => template.status !== 'retired');
}

/** 按阶段筛选（前端分组展示用）。 */
export function listTemplatesByStage(stage: Stage): TemplateV1[] {
  return TEMPLATES.filter((template) => template.stage === stage);
}

/** 按分类筛选。 */
export function listTemplatesByCategory(category: TaskCategory): TemplateV1[] {
  return TEMPLATES.filter((template) => template.category === category);
}

/**
 * 全量校验模板（CI 与运行时共用）。
 *
 * 与 `TEMPLATES` 的静态类型互补：类型只保证结构，这里保证**内容**也符合 DSL
 * （如高风险必须有 source_ids、规则 id 必须以模板号开头、reason_key 必须是 i18n key）。
 *
 * @throws {TemplateValidationError} 任一模板不合法
 */
export function validateTemplates(templates: readonly TemplateV1[] = TEMPLATES): TemplateV1[] {
  return templates.map((template) => parseTemplate(template));
}
