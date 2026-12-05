/**
 * 来源引用交叉校验（只读，不改任何文件）。
 *
 * 为什么需要这个脚本：
 * `packages/task-templates` 与 `apps/api/src/seed/knowledge-sources.ts` 是两份独立维护
 * 的事实源，靠 `source_id` 字符串拼接。一旦两边拼写风格不一致（`SRC-*` vs `SRC_*`），
 * 规则引擎按 docs/02 §6.3 会把 `requires_verified_source: true` 的高风险任务强制降级为
 * `needs_confirmation` —— 表现为"T03 永远进不了 to_do、start 被迁移表拒绝"，
 * 而两端都不会报错。这类跨文件字符串契约，人不该靠眼睛抓。
 *
 * 判定口径（写清楚，避免以后被误读成缺陷）：
 * - MISMATCH（退出码 1，可进 CI）
 *   · 模板引用了 seed 中不存在的 source_id
 *   · **高风险模板**（requires_verified_source=true）引用的来源存在但未核验
 *   · 高风险模板没有任何已核验来源，或干脆没写 source_ids
 * - WARNING（不阻断）
 *   · 低/中风险模板引用了未核验来源：§7.2 只要求高风险来源必须核验，
 *     对低风险来源强制 verified 会逼人把 demo 数据伪造成"生产核验"——
 *     那比显示"待核验"徽标更不诚实，所以这里只提示、不失败
 *   · 来源已核验但 verified_by !== 'demo-seed'：生产核验本来就该是真人/机构名，
 *     硬判失败会让"真实核验上线"这件事反而挂 CI
 *   · 孤儿来源（seed 有、模板未引用）：合法，检索与助手仍可使用
 *
 * 用法：`pnpm check:refs`（从仓库根执行）
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/* -------------------------------------------------------------------------- */
/* 最小结构类型：脚本只依赖字段名，不复制对方的类型定义（避免第三份事实源）      */
/* -------------------------------------------------------------------------- */

interface TemplateLite {
  template_id: string;
  risk_level: string;
  requires_verified_source: boolean;
  source_ids: string[];
}

interface SourceLite {
  source_id: string;
  verification_status: string;
  verified_by: string | null;
}

/* -------------------------------------------------------------------------- */
/* 运行时形状守卫：对方改导出名/字段名时，这里要"响亮地失败"，而不是静默 0 命中  */
/* -------------------------------------------------------------------------- */

function fail(message: string): never {
  throw new Error(`[check-source-refs] ${message}`);
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail(`${label} 期望对象，实际是 ${Array.isArray(value) ? 'array' : typeof value}`);
  }
  return value as Record<string, unknown>;
}

function asString(value: unknown, label: string): string {
  if (typeof value !== 'string') {
    fail(`${label} 期望字符串，实际是 ${typeof value}`);
  }
  return value;
}

function asStringArray(value: unknown, label: string): string[] {
  if (!Array.isArray(value)) {
    fail(`${label} 期望字符串数组，实际是 ${typeof value}`);
  }
  return value.map((item, index) => asString(item, `${label}[${index}]`));
}

function toTemplate(value: unknown, index: number): TemplateLite {
  const record = asRecord(value, `TEMPLATES[${index}]`);
  return {
    template_id: asString(record['template_id'], `TEMPLATES[${index}].template_id`),
    risk_level: asString(record['risk_level'], `TEMPLATES[${index}].risk_level`),
    requires_verified_source: record['requires_verified_source'] === true,
    source_ids: asStringArray(record['source_ids'], `TEMPLATES[${index}].source_ids`),
  };
}

function toSource(value: unknown, index: number): SourceLite {
  const record = asRecord(value, `KNOWLEDGE_SOURCE_SEEDS[${index}]`);
  const verifiedBy = record['verified_by'];
  if (verifiedBy !== null && typeof verifiedBy !== 'string') {
    fail(`KNOWLEDGE_SOURCE_SEEDS[${index}].verified_by 期望 string | null，实际是 ${typeof verifiedBy}`);
  }
  return {
    source_id: asString(record['source_id'], `KNOWLEDGE_SOURCE_SEEDS[${index}].source_id`),
    verification_status: asString(record['verification_status'], `KNOWLEDGE_SOURCE_SEEDS[${index}].verification_status`),
    verified_by: verifiedBy,
  };
}

/* -------------------------------------------------------------------------- */
/* 表头对齐：CJK 字符占两列宽，按显示宽度补齐，否则终端里必然错位                */
/* -------------------------------------------------------------------------- */

function displayWidth(text: string): number {
  let width = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    const isWide =
      (code >= 0x1100 && code <= 0x115f) ||
      (code >= 0x2e80 && code <= 0xa4cf) ||
      (code >= 0xac00 && code <= 0xd7a3) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xfe30 && code <= 0xfe6f) ||
      (code >= 0xff00 && code <= 0xff60) ||
      (code >= 0xffe0 && code <= 0xffe6);
    width += isWide ? 2 : 1;
  }
  return width;
}

function padCell(text: string, width: number): string {
  const padding = Math.max(0, width - displayWidth(text));
  return `${text}${' '.repeat(padding)}`;
}

function renderTable(headers: string[], rows: string[][]): string {
  const widths = headers.map((header, column) =>
    rows.reduce((max, row) => Math.max(max, displayWidth(row[column] ?? '')), displayWidth(header)),
  );
  const line = (cells: string): string => `| ${cells} |`;
  const renderRow = (row: string[]): string => line(row.map((cell, index) => padCell(cell, widths[index] ?? 0)).join(' | '));
  const separator = line(widths.map((width) => '-'.repeat(width)).join('-|-'));
  return [renderRow(headers), separator, ...rows.map(renderRow)].join('\n');
}

/* -------------------------------------------------------------------------- */
/* 主流程                                                                      */
/* -------------------------------------------------------------------------- */

interface Row {
  templateId: string;
  sourceId: string;
  exists: boolean;
  status: string;
  conclusion: string;
  isMismatch: boolean;
  isWarning: boolean;
}

async function loadExport(modulePath: string, exportName: string): Promise<unknown> {
  if (!existsSync(modulePath)) {
    fail(`找不到模块：${modulePath}`);
  }
  const module = (await import(pathToFileURL(modulePath).href)) as Record<string, unknown>;
  const value = module[exportName];
  if (value === undefined) {
    fail(`${modulePath} 未导出 ${exportName}（导出名被改过？）`);
  }
  return value;
}

async function main(): Promise<void> {
  const root = process.cwd();
  if (!existsSync(join(root, 'pnpm-workspace.yaml'))) {
    fail(`请在仓库根目录执行（当前 cwd=${root} 下没有 pnpm-workspace.yaml）`);
  }

  const templatesPath = join(root, 'packages/task-templates/src/index.ts');
  const seedPath = join(root, 'apps/api/src/seed/knowledge-sources.ts');

  const templatesRaw = await loadExport(templatesPath, 'TEMPLATES');
  if (!Array.isArray(templatesRaw)) {
    fail('TEMPLATES 不是数组');
  }
  const sourcesRaw = await loadExport(seedPath, 'KNOWLEDGE_SOURCE_SEEDS');
  if (!Array.isArray(sourcesRaw)) {
    fail('KNOWLEDGE_SOURCE_SEEDS 不是数组');
  }

  const templates = templatesRaw.map(toTemplate);
  const sources = sourcesRaw.map(toSource);
  const sourceById = new Map<string, SourceLite>(sources.map((source) => [source.source_id, source]));
  const referencedIds = new Set<string>();

  const rows: Row[] = [];
  const gateRows: string[][] = [];

  for (const template of templates) {
    // 高风险但没写 source_ids：模板治理的硬伤（迁移里甚至有 CHECK 约束兜底），单独成行
    if (template.source_ids.length === 0) {
      const isMismatch = template.requires_verified_source;
      rows.push({
        templateId: template.template_id,
        sourceId: '(none)',
        exists: false,
        status: '-',
        conclusion: isMismatch ? 'MISMATCH 高风险模板未绑定任何来源' : 'OK 无来源引用',
        isMismatch,
        isWarning: false,
      });
    }

    let verifiedHits = 0;
    for (const sourceId of template.source_ids) {
      referencedIds.add(sourceId);
      const source = sourceById.get(sourceId);

      if (source === undefined) {
        rows.push({
          templateId: template.template_id,
          sourceId,
          exists: false,
          status: '-',
          conclusion: 'MISMATCH seed 中不存在该 source_id（检查 - 与 _ 拼写）',
          isMismatch: true,
          isWarning: false,
        });
        continue;
      }

      if (source.verification_status !== 'verified') {
        // 高风险模板缺核验来源 = 引擎会降级 = 功能死锁，必须失败；
        // 低/中风险模板只是详情页显示"待核验"，属内容完备度问题，不阻断。
        const blocking = template.requires_verified_source;
        rows.push({
          templateId: template.template_id,
          sourceId,
          exists: true,
          status: source.verification_status,
          conclusion: blocking
            ? 'MISMATCH 高风险模板的来源未核验，任务会被降级'
            : 'WARN 来源未核验（低风险模板允许，前端显示待核验）',
          isMismatch: blocking,
          isWarning: !blocking,
        });
        continue;
      }

      verifiedHits += 1;
      const isDemo = source.verified_by === 'demo-seed';
      rows.push({
        templateId: template.template_id,
        sourceId,
        exists: true,
        status: `verified(${source.verified_by ?? 'null'})`,
        conclusion: isDemo ? 'OK demo 数据（需显示 Demo 徽标）' : 'WARN 已核验但 verified_by 非 demo-seed',
        isMismatch: false,
        isWarning: !isDemo,
      });
    }

    if (template.requires_verified_source) {
      const passed = verifiedHits > 0;
      gateRows.push([
        template.template_id,
        `${template.risk_level}`,
        `${verifiedHits}/${template.source_ids.length}`,
        passed ? 'PASS 可进入 to_do' : 'FAIL 将停在 needs_confirmation',
      ]);
    }
  }

  const orphans = sources.filter((source) => !referencedIds.has(source.source_id));

  const mismatchCount = rows.filter((row) => row.isMismatch).length;
  const warningCount = rows.filter((row) => row.isWarning).length + orphans.length;

  const output: string[] = [];
  output.push('=== ChinaMate 来源引用交叉校验（只读）===');
  output.push(`模板来源：packages/task-templates/src/index.ts（${templates.length} 个模板）`);
  output.push(`知识来源：apps/api/src/seed/knowledge-sources.ts（${sources.length} 条）`);
  output.push('');
  output.push(
    renderTable(
      ['模板', 'source_id', '是否存在', '状态', '结论'],
      rows.map((row) => [row.templateId, row.sourceId, row.exists ? '是' : '否', row.status, row.conclusion]),
    ),
  );
  output.push('');
  output.push('=== 高风险模板门禁（requires_verified_source=true）===');
  output.push(renderTable(['模板', 'risk_level', '已核验/引用', '结论'], gateRows));
  output.push('');
  output.push('=== 孤儿来源（seed 有、模板未引用；合法，仅提示）===');
  output.push(orphans.length === 0 ? '（无）' : orphans.map((source) => `${source.source_id} (${source.verification_status})`).join('\n'));
  output.push('');
  output.push(`MISMATCH: ${mismatchCount}`);
  output.push(`WARNING: ${warningCount}`);

  console.log(output.join('\n'));

  if (mismatchCount > 0) {
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 2;
});
