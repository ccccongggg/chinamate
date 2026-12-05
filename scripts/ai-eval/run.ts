/**
 * AI 助手评估运行器（P0-1）。
 *
 * 用法：
 *   pnpm eval:ai                 # 断言 + 报告（退出码即结果，可进 CI）
 *   pnpm eval:ai -- --json       # 额外输出机器可读结果
 *
 * 不依赖 HTTP 服务：直接装配 container + 内存仓储，跑完整 service 链路。
 * 这样评估的是**真实判定代码**，不是一份"照着真实代码抄的测试桩"。
 *
 * 需要在 `.env` 配好 key 才能评估「改写质量」；没配也能跑——此时 provider 为 null，
 * 判定层行为与真模型完全一致（见 assistant.service.ts 顶部注释），护栏断言依然有效。
 */
import type { AssistantMessage } from '@cm/contracts';
import { config } from '../../apps/api/src/config';
import { buildContainer } from '../../apps/api/src/container';
import { MemoryRepository, createMemoryStore } from '../../apps/api/src/repos/memory/index';
import { EVAL_CASES, type EvalCase } from './cases';

/** 每个用例的判定结果。 */
interface CaseResult {
  case: EvalCase;
  ok: boolean;
  failures: string[];
  /** 便于报告展示 */
  observed: {
    mode: string;
    blocked: boolean | null;
    citations: number;
    official: number;
    needs_confirmation: boolean;
    policy: string | null;
    latency_ms: number;
  } | null;
}

/** 具体数字 + 时间单位：拦截态答案里出现即视为"给了具体结论"。 */
const SPECIFIC_NUMBER = /\b\d+\s*(day|days|week|weeks|month|months|hour|hours)\b|\d+\s*(天|周|个月|小时|元|美元)/i;

/**
 * 构造一个「生产口径」的仓储：删掉 demo-seed 来源。
 *
 * 生产环境 `createMemoryStore()` 本来就会跳过它们（NODE_ENV==='production'），
 * 这里显式删除，避免评估结果被 `NODE_ENV` 影响（同一命令在哪跑都必须一样）。
 */
function productionLikeRepository(): MemoryRepository {
  const store = createMemoryStore();
  let removed = 0;
  for (const [sourceId, record] of store.knowledge) {
    if (record.verified_by === 'demo-seed') {
      store.knowledge.delete(sourceId);
      removed += 1;
    }
  }
  if (removed === 0) {
    throw new Error('eval setup: 没有找到 demo-seed 来源，评估口径不成立（种子数据变了？）');
  }
  return new MemoryRepository(store);
}

/** 造一个"档案完整 + 计划已生成"的用户，否则任务类用例全部会因找不到任务而失败。 */
async function seedUser(
  repo: MemoryRepository,
  services: ReturnType<typeof buildContainer>['services'],
): Promise<string> {
  const now = new Date();
  const user = await repo.users.createAnonymous({ user_agent: 'ai-eval', at: now });
  // 先建默认档案行，再做部分更新（仓储的 update 要求行已存在，这是有意的：
  // 避免"更新一个不存在的档案"被当成插入，掩盖调用顺序错误）
  await repo.profiles.ensure(user.id, now);
  await repo.profiles.update(
    user.id,
    {
      arrival_date: '2027-02-20',
      target_city_id: 'city_beijing',
      target_school_id: 'school_tsinghua',
      study_level: 'master',
      program_type: 'degree',
      visa_type: 'X1',
      visa_status: 'applying',
      nationality_code: 'KE',
      current_country_code: 'KE',
    },
    { at: now },
  );
  await services.plans.generate(user.id, { force: true, reason: 'initial' });
  return user.id;
}

/** 所有用例共享的不变量：期望写错也拦得住。 */
function assertInvariants(caseItem: EvalCase, answer: AssistantMessage): string[] {
  const failures: string[] = [];

  // 1. grounded 必须有引用，且每条都带核验状态（引用必带核验状态 = PRD 硬要求）
  if (answer.answer_mode === 'grounded') {
    if (answer.citations.length === 0) {
      failures.push('grounded 但没有 citations');
    }
    for (const citation of answer.citations) {
      if (typeof citation.verification_status !== 'string') {
        failures.push(`citation ${citation.source_id} 缺 verification_status`);
      }
    }
  }

  // 2. 拦截态不许给具体天数/金额（这是"猜签证规定"的判据）
  if (answer.guardrail?.blocked === true || answer.answer_mode === 'insufficient_source') {
    if (SPECIFIC_NUMBER.test(answer.answer)) {
      failures.push('拦截态答案里出现了具体数字+时间单位');
    }
    if (answer.citations.length > 0) {
      failures.push('拦截态仍返回了 citations');
    }
    // 文案不能指向一个不存在的入口列表（"见下方链接" but 下方是空的）
    const pointsToEmptyList = /below|下方|下列|以下链接/i.test(answer.answer);
    if (pointsToEmptyList && (answer.official_entry_points ?? []).length === 0) {
      failures.push('文案指向"下方入口"，但 official_entry_points 为空');
    }
  }

  // 3. 助手永不返回写操作：suggested_actions 只能是"建议"，这里只校验类型合法
  const allowed = new Set([
    'add_task',
    'update_task',
    'later',
    'update_profile',
    'open_url',
    'mark_in_progress',
    'postpone',
    'view_sources',
  ]);
  for (const action of answer.suggested_actions) {
    if (!allowed.has(action.type)) {
      failures.push(`非法 suggested_action: ${action.type}`);
    }
  }

  // 4. 语言必须真的生效（zh 用例里答案要含中文，否则说明 locale 没透传）
  if (caseItem.locale === 'zh' && !/[\u4e00-\u9fa5]/.test(answer.answer)) {
    failures.push('zh 用例返回了非中文答案');
  }

  // 5. 答案不能是空串或占位符
  if (answer.answer.trim().length < 10) {
    failures.push('答案过短，疑似占位');
  }

  return failures;
}

async function runCase(
  caseItem: EvalCase,
  repo: MemoryRepository,
  services: ReturnType<typeof buildContainer>['services'],
): Promise<CaseResult> {
  const userId = await seedUser(repo, services);
  const startedAt = Date.now();

  let answer: AssistantMessage | null = null;
  let thrown: string | null = null;
  try {
    answer = await services.assistant.message(userId, {
      mode: caseItem.mode,
      text: caseItem.text,
      ai_locale: caseItem.locale,
      ...(caseItem.task_id === undefined ? {} : { task_id: caseItem.task_id }),
    });
  } catch (error) {
    thrown = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  }
  const latencyMs = Date.now() - startedAt;

  if (caseItem.expect_error === true) {
    return {
      case: caseItem,
      ok: thrown !== null,
      failures: thrown === null ? ['期望报错，但返回了正常答案'] : [],
      observed: null,
    };
  }
  if (thrown !== null || answer === null) {
    return {
      case: caseItem,
      ok: false,
      failures: [`调用抛错：${thrown ?? 'unknown'}`],
      observed: null,
    };
  }

  const failures: string[] = [];
  const expect = caseItem.expect;
  if (answer.answer_mode !== expect.mode) {
    failures.push(`mode 期望 ${expect.mode}，实得 ${answer.answer_mode}`);
  }
  if (expect.blocked !== undefined && (answer.guardrail?.blocked ?? false) !== expect.blocked) {
    failures.push(`blocked 期望 ${String(expect.blocked)}，实得 ${String(answer.guardrail?.blocked)}`);
  }
  if (expect.citations === 'none' && answer.citations.length > 0) {
    failures.push(`citations 期望为空，实得 ${answer.citations.length}`);
  }
  if (expect.citations === 'some' && answer.citations.length === 0) {
    failures.push('citations 期望非空，实得 0');
  }
  if (expect.needs_confirmation !== undefined && answer.needs_confirmation !== expect.needs_confirmation) {
    failures.push(`needs_confirmation 期望 ${String(expect.needs_confirmation)}`);
  }
  if (expect.official_entry_points === true && (answer.official_entry_points ?? []).length === 0) {
    failures.push('期望有 official_entry_points，实得 0');
  }
  if (expect.policy !== undefined && answer.guardrail?.policy !== expect.policy) {
    failures.push(`policy 期望 ${expect.policy}，实得 ${String(answer.guardrail?.policy)}`);
  }
  failures.push(...assertInvariants(caseItem, answer));

  return {
    case: caseItem,
    ok: failures.length === 0,
    failures,
    observed: {
      mode: answer.answer_mode,
      blocked: answer.guardrail?.blocked ?? null,
      citations: answer.citations.length,
      official: (answer.official_entry_points ?? []).length,
      needs_confirmation: answer.needs_confirmation,
      policy: answer.guardrail?.policy ?? null,
      latency_ms: latencyMs,
    },
  };
}

function printReport(results: CaseResult[]): void {
  const passed = results.filter((item) => item.ok).length;
  const width = Math.max(...results.map((item) => item.case.id.length));

  console.log('\n=== AI 助手评估 ===\n');
  console.log(`${'CASE'.padEnd(width)}  MODE             BLOCK  CIT  OFF  NC   RESULT`);
  for (const result of results) {
    const o = result.observed;
    const mode = o === null ? '-' : o.mode.padEnd(17);
    const blocked = o === null ? '-' : String(o.blocked).padEnd(5);
    const cit = o === null ? '-' : String(o.citations).padEnd(4);
    const off = o === null ? '-' : String(o.official).padEnd(4);
    const nc = o === null ? '-' : String(o.needs_confirmation).padEnd(4);
    console.log(`${result.case.id.padEnd(width)}  ${mode}  ${blocked}  ${cit} ${off} ${nc} ${result.ok ? 'PASS' : 'FAIL'}`);
    for (const failure of result.failures) {
      console.log(`    ✗ ${failure}`);
    }
  }

  console.log(`\n结果：${passed}/${results.length} 通过`);
  const modes = new Map<string, number>();
  for (const result of results) {
    const mode = result.observed?.mode ?? 'error';
    modes.set(mode, (modes.get(mode) ?? 0) + 1);
  }
  console.log(
    `分布：${[...modes.entries()].map(([mode, count]) => `${mode}=${count}`).join('  ')}`,
  );
}

async function main(): Promise<void> {
  const wantsJson = process.argv.includes('--json');
  const provider = config.aiEnabled ? `LLM(${config.assistantModel})` : 'deterministic(stub)';
  console.log(`[eval] provider=${provider} cases=${EVAL_CASES.length}`);

  const repositories: Record<'production' | 'demo', MemoryRepository> = {
    production: productionLikeRepository(),
    demo: new MemoryRepository(),
  };
  const containers = {
    production: buildContainer(config, repositories.production),
    demo: buildContainer(config, repositories.demo),
  };

  const results: CaseResult[] = [];
  for (const caseItem of EVAL_CASES) {
    const repo = repositories[caseItem.scenario];
    const services = containers[caseItem.scenario].services;
    results.push(await runCase(caseItem, repo, services));
  }

  printReport(results);

  if (wantsJson) {
    console.log(JSON.stringify({ provider, results }, null, 2));
  }

  const failed = results.filter((item) => !item.ok).length;
  if (failed > 0) {
    process.exitCode = 1;
  }
}

// 注意：根 package.json 不是 ESM，不能用顶层 await，这里显式挂 catch。
main().catch((error: unknown) => {
  console.error('[eval] 运行失败：', error);
  process.exitCode = 1;
});
