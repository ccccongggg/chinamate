/**
 * 字段引用一致性门禁（只读，不改任何文件）。
 *
 * 为什么需要这个脚本：
 * `packages/task-templates` 的谓词用 `profile.*` 字符串引用档案字段，而
 * `apps/api/src/modules/rules/engine-adapter.ts` 用另一套名字把它们映射到 DB 列。
 * 两端如果漂移（如模板写 `profile.nationality`、映射表只有 `profile.nationality_code`），
 * 规则引擎会把字段判为 UNKNOWN → 任务全部停在 needs_confirmation，
 * 但两端都不会报错、typecheck 和单测全绿。2026-12-03 就发生过一次：
 * 11 个任务全部断链，主链路一条都走不通。
 *
 * 判定：
 * - MISMATCH（退出码 1，进 CI 阻断）：模板引用了引擎快照中不存在的 profile.* 字段
 * - OK：字段存在，或属于 task.* / meta.* / config.* 等非档案作用域
 *
 * 用法：`pnpm check:fields`（从仓库根执行）
 */
import { TEMPLATES } from '@cm/task-templates';
import {
  PROFILE_FIELD_MAP,
  PROGRESSIVE_ALIASES,
} from '../apps/api/src/modules/rules/engine-adapter';
import type { TemplateV1 } from '@cm/rule-engine';

interface FieldRef {
  field: string;
  path: string;
}

function fail(message: string): never {
  throw new Error(`[check-field-refs] ${message}`);
}

if (!Array.isArray(TEMPLATES) || TEMPLATES.length === 0) {
  fail('TEMPLATES is empty or not an array');
}
if (!Array.isArray(PROFILE_FIELD_MAP) || !Array.isArray(PROGRESSIVE_ALIASES)) {
  fail('engine-adapter field maps are missing');
}

/** 模板中所有被引用的字段（递归遍历谓词/规则对象）。 */
function collectFieldRefs(node: unknown, path: string, out: FieldRef[]): void {
  if (Array.isArray(node)) {
    node.forEach((value, index) => collectFieldRefs(value, `${path}[${index}]`, out));
    return;
  }
  if (node === null || typeof node !== 'object') return;
  for (const [key, value] of Object.entries(node)) {
    if (key === 'field' && typeof value === 'string') {
      out.push({ field: value, path });
    }
    collectFieldRefs(value, `${path}.${key}`, out);
  }
}

const knownFields = new Set<string>([
  ...PROFILE_FIELD_MAP.map(([qualified]) => qualified),
  ...PROGRESSIVE_ALIASES.map((alias) => alias.qualified),
]);

const rows: Array<{ template: string; field: string; path: string; status: string; note: string }> = [];
for (const template of TEMPLATES as readonly TemplateV1[]) {
  const refs: FieldRef[] = [];
  collectFieldRefs(template, template.template_id, refs);
  const seen = new Set<string>();
  for (const ref of refs) {
    const key = `${ref.field}@${ref.path}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (!ref.field.startsWith('profile.')) continue;
    const ok = knownFields.has(ref.field);
    rows.push({
      template: template.template_id,
      field: ref.field,
      path: ref.path.replace(`${template.template_id}.`, ''),
      status: ok ? 'OK' : 'MISMATCH',
      note: ok ? 'mapped' : 'engine snapshot has no such field',
    });
  }
}

const width = (s: string) => [...s].reduce((n, c) => n + (c.charCodeAt(0) > 255 ? 2 : 1), 0);
const pad = (s: string, w: number) => s + ' '.repeat(Math.max(0, w - width(s)));
const cols = ['模板', '字段', '路径', '状态', '说明'] as const;
const data = rows.map((r) => [r.template, r.field, r.path, r.status, r.note]);
const widths = cols.map((c, i) => Math.max(width(c), ...data.map((row) => width(row[i]))));
const line = (cells: readonly string[]) => `| ${cells.map((c, i) => pad(c, widths[i])).join(' | ')} |`;

console.log('\n=== 模板字段引用一致性 ===\n');
console.log(line(cols));
console.log(`| ${widths.map((w) => '-'.repeat(w)).join(' | ')} |`);
for (const row of data) console.log(line(row));

const mismatch = rows.filter((r) => r.status === 'MISMATCH').length;
console.log(`\nREFERENCES: ${rows.length}`);
console.log(`KNOWN FIELDS: ${knownFields.size}`);
console.log(`MISMATCH: ${mismatch}`);
if (mismatch > 0) {
  console.error('字段断链会让任务静默停在 needs_confirmation，请在 engine-adapter 补映射或修正模板字段名。');
  process.exit(1);
}
