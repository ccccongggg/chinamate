/**
 * 计划与首页路由。
 *
 * `/home/summary` 挂在这里而**不是单独的 home.routes.ts**：首页聚合的每个字段
 * 都来自当前计划（倒计时取 `plans.anchor_date`、进度取 `user_tasks`），
 * 拆文件只会让「计划变了但首页没变」这类 bug 更难发现。
 * （与 team-lead 的任务卡目录有 1 个文件的差异，已在交付报告中说明。）
 */
import { PlanGenerateRequestSchema } from '@cm/contracts';
import { Router } from 'express';
import type { Container } from '../container';
import { asyncRoute } from '../middleware/error-handler';
import { idempotency } from '../middleware/idempotency';
import { requireSession, userIdOf } from '../middleware/session';
import { notFound } from '../errors';

/** 注册计划路由。 */
export function registerPlansRoutes(router: Router, container: Container): void {
  const { services, repo, config } = container;

  router.post(
    '/plans/generate',
    requireSession,
    idempotency({ repo, endpoint: 'plans.generate', ttlHours: config.idempotencyTtlHours }),
    asyncRoute(async (req, res) => {
      // 请求体可省略（前端点「重新生成」时不带 body）
      const request = PlanGenerateRequestSchema.parse(req.body ?? {});
      const plan = await services.plans.generate(userIdOf(req), request);
      res.status(201).json(plan);
    }),
  );

  router.get(
    '/plans/current',
    requireSession,
    asyncRoute(async (req, res) => {
      const plan = await services.plans.currentPlan(userIdOf(req));
      if (plan === null) {
        throw notFound('No plan has been generated yet. Call POST /api/v1/plans/generate first.');
      }
      res.status(200).json(plan);
    }),
  );

  router.get(
    '/home/summary',
    requireSession,
    asyncRoute(async (req, res) => {
      const summary = await services.plans.homeSummary(userIdOf(req));
      res.status(200).json(summary);
    }),
  );
}
