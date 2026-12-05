/**
 * 任务模板 DSL 的运行时校验（zod）。
 *
 * DSL 的三条硬约定（架构文档 §6.1）：
 * 1. 只能表达可判定的真假 —— 不允许「大概/通常/建议」；
 * 2. 不允许在规则里写死具体国家的政策条件（国籍只作为 scope 过滤维度）；
 * 3. `reason_key` 必须是 i18n key —— 引擎不返回人话文案。
 *
 * 这里的 schema 是**内容资产的守门人**：CI 里由 `@cm/task-templates` 的
 * `graph.spec.ts` 全量跑一遍；运行时加载模板时再跑一遍，避免线上出现半坏的模板。
 */
import { z } from 'zod';

import type {
  ApplicabilityRuleDef,
  Comparison,
  DueRule,
  LocalizedText,
  Predicate,
  TemplateV1,
} from './types';

/** 任务编号：`T01`–`T19`。 */
export const TEMPLATE_ID_PATTERN = /^T(0[1-9]|1[0-9])$/;

/** 字段引用：`profile.*` / `meta.*` / `task.*` / `derived.*` / `config.*`。 */
export const FIELD_REF_PATTERN = /^(profile|meta|task|derived|config)\.[a-z0-9_.]+$/;

const templateIdSchema = z.string().regex(TEMPLATE_ID_PATTERN, 'must match ^T(0[1-9]|1[0-9])$');
const reasonKeySchema = z.string().regex(/^reason\.[a-z0-9_.]+$/, 'reason_key must be an i18n key');

/** 双语文本。 */
export const localizedTextSchema: z.ZodType<LocalizedText> = z
  .object({
    en: z.string().min(1, 'en text is required'),
    zh: z.string().min(1, 'zh text is required'),
  })
  .strict();

const operandScalarSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const operandSchema = z.union([operandScalarSchema, z.array(operandScalarSchema)]);

/** 单个字段比较。 */
export const comparisonSchema: z.ZodType<Comparison> = z
  .object({
    op: z.enum(['eq', 'neq', 'in', 'not_in', 'gte', 'lte', 'exists', 'truthy']),
    field: z.string().regex(FIELD_REF_PATTERN, 'field must be namespaced, e.g. profile.study_level'),
    value: operandSchema.optional(),
  })
  .strict();

/** 谓词（递归）。 */
export const predicateSchema: z.ZodType<Predicate> = z.lazy(() =>
  z.union([
    comparisonSchema,
    z.object({ all: z.array(predicateSchema).min(1) }).strict(),
    z.object({ any: z.array(predicateSchema).min(1) }).strict(),
    z.object({ not: predicateSchema }).strict(),
  ]),
);

/** 一条适用性规则。 */
export const applicabilityRuleSchema: z.ZodType<ApplicabilityRuleDef> = z
  .object({
    id: z.string().regex(/^T[0-9]{2}-R[0-9]{1,2}$/, 'rule id must look like T03-R1'),
    when: predicateSchema,
    verdict: z.enum(['applies', 'not_applies', 'needs_confirmation']),
    reason_key: reasonKeySchema,
    missing_fields: z.array(z.string().min(1)).max(12).optional(),
  })
  .strict();

/** 截止日规则（5 种形态，覆盖 6 档 `due_source`）。 */
export const dueRuleSchema: z.ZodType<DueRule> = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('anchor_offset'),
      anchor: z.literal('arrival_date'),
      offset_days: z.number().int().min(-365).max(365),
    })
    .strict(),
  z
    .object({
      kind: z.literal('fixed_offset'),
      offset_days: z.number().int().min(0).max(365),
    })
    .strict(),
  z
    .object({
      kind: z.literal('after_prerequisite'),
      prerequisite_id: templateIdSchema,
      offset_days: z.number().int().min(0).max(30),
    })
    .strict(),
  z
    .object({
      kind: z.literal('official_window'),
      source_id: z.string().min(1),
      days_before_anchor: z.number().int().min(0).max(365),
      tolerance_days: z.number().int().min(0).max(14).optional(),
    })
    .strict(),
  z.object({ kind: z.literal('unknown') }).strict(),
]);

/** 提醒规则。 */
export const reminderRuleSchema = z
  .object({
    id: z.string().regex(/^R-[A-Z0-9-]{2,20}$/).optional(),
    kind: z.enum(['before_due', 'on_due', 'after_due']),
    days: z.number().int().min(0).max(30),
    channel: z.enum(['in_app', 'push']),
    mergeable: z.boolean(),
  })
  .strict()
  .refine((rule) => rule.kind !== 'on_due' || rule.days === 0, {
    message: 'on_due reminder must use days=0',
    path: ['days'],
  });

const stepSchema = z
  .object({
    en: z.string().min(1),
    zh: z.string().min(1),
    help_key: z.string().nullable().optional(),
  })
  .strict();

const materialSchema = z
  .object({
    en: z.string().min(1),
    zh: z.string().min(1),
    required: z.boolean().default(true),
    note_key: z.string().nullable().optional(),
  })
  .strict();

const completionCriterionSchema = z
  .object({
    en: z.string().min(1),
    zh: z.string().min(1),
    key: z.string().min(1).optional(),
  })
  .strict();

/** 任务模板 V1。 */
export const templateSchema = z
  .object({
    template_id: templateIdSchema,
    version: z.number().int().min(1),
    status: z.enum(['draft', 'active', 'retired']).default('active'),
    title: localizedTextSchema,
    description: localizedTextSchema,
    category: z.enum(['admin', 'travel', 'life', 'arrival']),
    stage: z.enum(['pre_departure_far', 'pre_departure_mid', 'pre_departure_near', 'arrival']),
    risk_level: z.enum(['low', 'medium', 'high']),
    priority_base: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    trigger_conditions: predicateSchema,
    applicability_rules: z.array(applicabilityRuleSchema).max(12),
    due_rule: dueRuleSchema,
    prerequisite_ids: z
      .array(templateIdSchema)
      .max(12)
      .refine((ids) => new Set(ids).size === ids.length, 'prerequisite_ids must be unique'),
    steps: z.array(stepSchema).min(1).max(10),
    materials: z.array(materialSchema).max(20),
    source_ids: z.array(z.string().min(1)).max(12),
    requires_verified_source: z.boolean().default(false),
    completion_criteria: z.array(completionCriterionSchema).min(1).max(8),
    reminder_rules: z.array(reminderRuleSchema).max(6),
    estimated_minutes: z.number().int().min(5).max(2880).optional(),
    last_reviewed_at: z.string().nullable().optional(),
  })
  .strict()
  .superRefine((template, ctx) => {
    if (template.risk_level === 'high' && template.source_ids.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['source_ids'],
        message: 'risk_level=high 的模板必须至少有一个 source_id',
      });
    }
    if (template.prerequisite_ids.includes(template.template_id)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['prerequisite_ids'],
        message: '模板不能依赖自己',
      });
    }
    if (template.requires_verified_source && template.source_ids.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['source_ids'],
        message: 'requires_verified_source=true 的模板必须声明 source_ids',
      });
    }
    const ruleIds = template.applicability_rules.map((rule) => rule.id);
    if (new Set(ruleIds).size !== ruleIds.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['applicability_rules'],
        message: 'applies 规则 id 必须唯一',
      });
    }
    for (const rule of template.applicability_rules) {
      if (!rule.id.startsWith(template.template_id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['applicability_rules'],
          message: `规则 id ${rule.id} 必须以其模板号 ${template.template_id} 开头`,
        });
      }
    }
  });

/** 模板 DSL 的解析产物类型。 */
export type TemplateV1Parsed = z.output<typeof templateSchema>;

/**
 * 编译期断言：zod 解析结果必须可赋值给 `TemplateV1`。
 *
 * 这行代码本身不做任何事，作用是让"schema 与领域类型漂移"在 `tsc` 阶段就报错。
 */
export const assertParsedTemplateMatchesType: (parsed: TemplateV1Parsed) => TemplateV1 = (parsed) => parsed;

/** 模板校验失败。 */
export class TemplateValidationError extends Error {
  readonly issues: z.ZodIssue[];

  constructor(issues: z.ZodIssue[], label = 'template') {
    super(`${label} validation failed: ${issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`);
    this.name = 'TemplateValidationError';
    this.issues = issues;
  }
}

/**
 * 校验并返回模板（失败抛 {@link TemplateValidationError}）。
 *
 * @param input 待校验的模板数据（通常来自内容资产或数据库）
 */
export function parseTemplate(input: unknown): TemplateV1 {
  const result = templateSchema.safeParse(input);
  if (!result.success) {
    const id =
      typeof input === 'object' && input !== null && 'template_id' in input
        ? String((input as { template_id: unknown }).template_id)
        : 'unknown';
    throw new TemplateValidationError(result.error.issues, `template ${id}`);
  }
  return result.data;
}

/** 校验但不抛错。 */
export function safeParseTemplate(input: unknown): z.SafeParseReturnType<unknown, TemplateV1Parsed> {
  return templateSchema.safeParse(input);
}
