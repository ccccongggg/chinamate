import { TemplateGraphCycleError, buildPrerequisiteMap, evaluatePlan, findCycle, parseTemplate } from '@cm/rule-engine';
import type { FieldValue, ProfileSnapshot, TemplateV1 } from '@cm/rule-engine';
import { describe, expect, it } from 'vitest';

import {
  TEMPLATES,
  TEMPLATE_IDS,
  TEMPLATE_REGISTRY,
  getTemplate,
  listActiveTemplates,
  listTemplatesByCategory,
  listTemplatesByStage,
  validateTemplates,
} from '../src/index';

const HIGH_RISK_IDS = ['T03', 'T04', 'T05'];

describe('task-templates — 内容完整性', () => {
  it('恰好 11 个模板，编号为 T01–T11 且不重复', () => {
    expect(TEMPLATES).toHaveLength(11);
    expect(TEMPLATE_IDS).toEqual([
      'T01',
      'T02',
      'T03',
      'T04',
      'T05',
      'T06',
      'T07',
      'T08',
      'T09',
      'T10',
      'T11',
    ]);
    expect(new Set(TEMPLATE_IDS).size).toBe(11);
  });

  it.each(TEMPLATES.map((template) => [template.template_id, template] as const))(
    '%s 通过 TemplateV1 schema 校验',
    (_id, template) => {
      expect(() => parseTemplate(template)).not.toThrow();
    },
  );

  it('validateTemplates 全量校验通过并返回 11 条', () => {
    expect(validateTemplates()).toHaveLength(11);
  });

  it('registry 与列表一致', () => {
    expect(TEMPLATE_REGISTRY.size).toBe(11);
    expect(getTemplate('T03')?.template_id).toBe('T03');
    expect(getTemplate('T99')).toBeUndefined();
    expect(listActiveTemplates()).toHaveLength(11);
  });

  it('按阶段与分类筛选可用', () => {
    expect(listTemplatesByStage('pre_departure_far').length).toBeGreaterThanOrEqual(3);
    expect(listTemplatesByStage('arrival').map((template) => template.template_id)).toEqual(['T08']);
    expect(listTemplatesByCategory('admin').length).toBeGreaterThanOrEqual(5);
    expect(listTemplatesByCategory('travel').map((template) => template.template_id)).toEqual(['T07']);
  });
});

describe('task-templates — 双语齐全（T01–T11 全部）', () => {
  it.each(TEMPLATES.map((template) => [template.template_id, template] as const))(
    '%s 的 title / description / steps / materials / completion_criteria 中英双语非空',
    (_id, template: TemplateV1) => {
      const localizedPairs = [
        template.title,
        template.description,
        ...template.steps,
        ...template.materials,
        ...template.completion_criteria,
      ];
      for (const pair of localizedPairs) {
        expect(pair.en.trim().length).toBeGreaterThan(1);
        expect(pair.zh.trim().length).toBeGreaterThan(1);
      }
    },
  );

  it.each(TEMPLATES.map((template) => [template.template_id, template] as const))(
    '%s 至少 2 个 steps，且至少 1 条完成标准',
    (_id, template: TemplateV1) => {
      expect(template.steps.length).toBeGreaterThanOrEqual(2);
      expect(template.completion_criteria.length).toBeGreaterThanOrEqual(1);
    },
  );
});

describe('task-templates — 风险管理', () => {
  it('高风险模板（T03/T04/T05）必须声明 source_ids 并要求已核验来源', () => {
    for (const templateId of HIGH_RISK_IDS) {
      const template = getTemplate(templateId) as TemplateV1;
      expect(template.risk_level).toBe('high');
      expect(template.source_ids.length).toBeGreaterThan(0);
      expect(template.requires_verified_source).toBe(true);
      expect(template.priority_base).toBe(3);
    }
  });

  it('高风险模板的 source_id 都带官方渠道前缀（不是随便编的字符串）', () => {
    const officialPrefixes = ['SRC_MFA', 'SRC_EMBASSY', 'SRC_VISA'];
    for (const templateId of HIGH_RISK_IDS) {
      const template = getTemplate(templateId) as TemplateV1;
      for (const sourceId of template.source_ids) {
        expect(officialPrefixes.some((prefix) => sourceId.startsWith(prefix))).toBe(true);
      }
    }
  });

  it('非高风险模板可以没有 source_ids，但声明了就要非空字符串', () => {
    for (const template of TEMPLATES) {
      for (const sourceId of template.source_ids) {
        expect(sourceId.trim().length).toBeGreaterThan(0);
        expect(sourceId).toMatch(/^SRC_[A-Z0-9_]+$/);
      }
    }
  });
});

describe('task-templates — 依赖图', () => {
  it('依赖图无环（findCycle 返回 null）', () => {
    expect(findCycle(TEMPLATES)).toBeNull();
  });

  it('拓扑排序不抛环异常（用引擎图算法回归）', () => {
    expect(() => buildPrerequisiteMap(TEMPLATES)).not.toThrow();
    // 直接对模板图做一次排序检查：所有节点都能排出来
    const prerequisites = buildPrerequisiteMap(TEMPLATES);
    const visited = new Set<string>();
    const visit = (id: string, stack: Set<string>): void => {
      if (stack.has(id)) {
        throw new TemplateGraphCycleError([...stack, id]);
      }
      if (visited.has(id)) {
        return;
      }
      const nextStack = new Set(stack).add(id);
      for (const prerequisite of prerequisites.get(id) ?? []) {
        visit(prerequisite, nextStack);
      }
      visited.add(id);
    };
    for (const id of TEMPLATE_IDS) {
      visit(id, new Set());
    }
    expect(visited.size).toBe(11);
  });

  it('prerequisite_ids 全部指向存在的模板', () => {
    const known = new Set(TEMPLATE_IDS);
    for (const template of TEMPLATES) {
      for (const prerequisiteId of template.prerequisite_ids) {
        expect(known.has(prerequisiteId)).toBe(true);
        expect(prerequisiteId).not.toBe(template.template_id);
      }
    }
  });

  it('due_rule.after_prerequisite 的前置必须存在且真的在前置列表里', () => {
    const known = new Set(TEMPLATE_IDS);
    for (const template of TEMPLATES) {
      if (template.due_rule.kind === 'after_prerequisite') {
        expect(known.has(template.due_rule.prerequisite_id)).toBe(true);
        expect(template.prerequisite_ids).toContain(template.due_rule.prerequisite_id);
      }
    }
  });

  it('PRD §7.3 的依赖关系被如实表达', () => {
    expect(getTemplate('T03')?.prerequisite_ids).toEqual(['T01', 'T02']);
    expect(getTemplate('T04')?.prerequisite_ids).toEqual(['T03']);
    expect(getTemplate('T05')?.prerequisite_ids).toEqual(['T04']);
    expect(getTemplate('T06')?.prerequisite_ids).toEqual(['T01']);
    expect(getTemplate('T08')?.prerequisite_ids).toEqual(['T06', 'T07']);
    expect(getTemplate('T11')?.prerequisite_ids).toEqual([
      'T01',
      'T02',
      'T03',
      'T04',
      'T05',
      'T06',
      'T07',
      'T08',
      'T09',
      'T10',
    ]);
  });

  it('依赖关系支持并行：无前置的任务至少 3 个', () => {
    const roots = TEMPLATES.filter((template) => template.prerequisite_ids.length === 0);
    expect(roots.length).toBeGreaterThanOrEqual(3);
  });
});

describe('task-templates — DSL 约束', () => {
  it('模板编号与规则 id 前缀一致', () => {
    for (const template of TEMPLATES) {
      for (const rule of template.applicability_rules) {
        expect(rule.id.startsWith(template.template_id)).toBe(true);
        expect(rule.reason_key.startsWith('reason.')).toBe(true);
      }
    }
  });

  it('trigger_conditions 使用的字段都带命名空间', () => {
    const fieldPattern = /^(profile|meta|task|derived|config)\.[a-z0-9_.]+$/;
    const collect = (node: unknown): string[] => {
      if (node === null || typeof node !== 'object') {
        return [];
      }
      const record = node as Record<string, unknown>;
      if (typeof record.field === 'string') {
        return [record.field];
      }
      if (Array.isArray(record.all)) {
        return record.all.flatMap(collect);
      }
      if (Array.isArray(record.any)) {
        return record.any.flatMap(collect);
      }
      if (record.not !== undefined) {
        return collect(record.not);
      }
      return [];
    };

    for (const template of TEMPLATES) {
      const fields = [
        ...collect(template.trigger_conditions),
        ...template.applicability_rules.flatMap((rule) => collect(rule.when)),
      ];
      expect(fields.length).toBeGreaterThan(0);
      for (const field of fields) {
        expect(field).toMatch(fieldPattern);
      }
    }
  });

  it('提醒规则数量与语义合法（on_due 必须 0 天）', () => {
    for (const template of TEMPLATES) {
      expect(template.reminder_rules.length).toBeLessThanOrEqual(6);
      for (const reminder of template.reminder_rules) {
        if (reminder.kind === 'on_due') {
          expect(reminder.days).toBe(0);
        }
        if (reminder.kind === 'after_due') {
          expect(reminder.channel).toBe('in_app');
        }
      }
    }
  });

  it('日期规则全部是"建议值"或"依赖推导"，没有任何模板伪造官方时限', () => {
    for (const template of TEMPLATES) {
      expect(['anchor_offset', 'after_prerequisite', 'official_window']).toContain(
        template.due_rule.kind,
      );
    }
    // 第一阶段没有录入核验过的官方时限 → 不允许出现 official_window
    const officialWindows = TEMPLATES.filter((template) => template.due_rule.kind === 'official_window');
    expect(officialWindows).toEqual([]);
  });
});

/* -------------------------------------------------------------------------- */
/* 与 rule-engine 的跨包集成（真实内容 + 真实引擎）                              */
/* -------------------------------------------------------------------------- */

function confirmed(value: unknown): FieldValue {
  return { value, provenance: 'user_confirmed' };
}

function fullProfile(): ProfileSnapshot {
  return {
    userId: 'u_integration',
    arrivalDate: '2027-08-20',
    fields: {
      'profile.plan_to_study_in_china': confirmed(true),
      'profile.target_school_id': confirmed('SCH_001'),
      'profile.target_city_id': confirmed('CITY_BJ'),
      'profile.nationality': confirmed('NG'),
      'profile.current_country': confirmed('NG'),
      'profile.study_level': confirmed('master'),
      'profile.has_admission_offer': confirmed(true),
      'profile.passport_valid_6m': confirmed(true),
      'profile.visa_type': confirmed('X1'),
      'profile.visa_status': confirmed('not_started'),
      'profile.accommodation_status': confirmed('undecided'),
    },
  };
}

describe('task-templates — 与 rule-engine 集成', () => {
  const ctx = { now: '2027-07-01T00:00:00.000Z' };

  it('真实 11 个模板可以生成完整计划', () => {
    const result = evaluatePlan({ profile: fullProfile(), templates: [...TEMPLATES] }, ctx);

    expect(result.counts.total).toBe(11);
    expect(result.decisions).toHaveLength(11);
    expect(result.warnings.some((warning) => warning.code === 'HIGH_RISK_SOURCE_PENDING_REVIEW')).toBe(true);
    // 没有核验过的官方来源 → 不允许出现 due_source=official
    expect(result.decisions.some((decision) => decision.dueSource === 'official')).toBe(false);
    // 高风险任务必须展示为待确认，而不是"已确认适用"
    for (const templateId of HIGH_RISK_IDS) {
      const decision = result.decisions.find((item) => item.taskId === templateId) as { applicability: string };
      expect(decision.applicability).toBe('needs_confirmation');
    }
  });

  it('无抵达日期时不崩溃、不伪造日期', () => {
    const profile = { ...fullProfile(), arrivalDate: null };
    const result = evaluatePlan({ profile, templates: [...TEMPLATES] }, ctx);
    for (const decision of result.decisions) {
      expect(decision.dueAt).toBeNull();
    }
    expect(result.warnings.some((warning) => warning.code === 'NO_ARRIVAL_DATE')).toBe(true);
  });

  it('同一档案两次生成结果完全一致（可复现）', () => {
    const first = evaluatePlan({ profile: fullProfile(), templates: [...TEMPLATES] }, ctx);
    const second = evaluatePlan({ profile: fullProfile(), templates: [...TEMPLATES] }, ctx);
    expect(first.decisions.map((decision) => [decision.taskId, decision.priorityScore, decision.dueAt])).toEqual(
      second.decisions.map((decision) => [decision.taskId, decision.priorityScore, decision.dueAt]),
    );
    expect(first.inputHash).toBe(second.inputHash);
  });
});
