/**
 * 任务路由。
 *
 * 注意 `PATCH /tasks/:id`：**只接受 `action`**，不接受直接改 `status`
 * （状态只能通过状态机迁移，docs/02 §2.3）。延期走独立端点，因为它不是状态迁移。
 */
import { PostponeRequestSchema, StatusPatchSchema } from '@cm/contracts';
import { Router } from 'express';
import type { Container } from '../container';
import { asyncRoute } from '../middleware/error-handler';
import { idempotency } from '../middleware/idempotency';
import { requireSession, userIdOf } from '../middleware/session';
import { normalizeTaskQuery } from '../modules/tasks/tasks.service';

/** 注册任务路由。 */
export function registerTasksRoutes(router: Router, container: Container): void {
  const { services, repo, config } = container;

  router.get(
    '/tasks',
    requireSession,
    asyncRoute(async (req, res) => {
      const query = normalizeTaskQuery({
        status: asMulti(req.query['status']),
        category: asMulti(req.query['category']),
        stage: asMulti(req.query['stage']),
        priority: asMulti(req.query['priority']),
        sort: asString(req.query['sort']),
        cursor: asString(req.query['cursor']),
        limit: asNumber(req.query['limit']),
        include_excluded: asString(req.query['include_excluded']),
      });
      const result = await services.tasks.list(userIdOf(req), query);
      res.status(200).json(result);
    }),
  );

  router.get(
    '/tasks/:id',
    requireSession,
    asyncRoute(async (req, res) => {
      const detail = await services.tasks.detail(userIdOf(req), requireParam(req.params['id']));
      res.status(200).json(detail);
    }),
  );

  router.patch(
    '/tasks/:id',
    requireSession,
    asyncRoute(async (req, res) => {
      const patch = StatusPatchSchema.parse(req.body);
      const result = await services.tasks.patch(userIdOf(req), requireParam(req.params['id']), patch);
      res.status(200).json(result);
    }),
  );

  router.post(
    '/tasks/:id/postpone',
    requireSession,
    idempotency({ repo, endpoint: 'tasks.postpone', ttlHours: config.idempotencyTtlHours }),
    asyncRoute(async (req, res) => {
      const body = PostponeRequestSchema.parse(req.body);
      const result = await services.tasks.postpone(userIdOf(req), requireParam(req.params['id']), body);
      res.status(200).json(result);
    }),
  );
}

/** Express 的 query 值可能是 string | string[] | ParsedQs…，这里只放行前两种。 */
function asMulti(value: unknown): string | string[] | undefined {
  if (typeof value === 'string') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === 'string');
  }
  return undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function asNumber(value: unknown): number | undefined {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function requireParam(value: string | undefined): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error('route parameter is missing');
  }
  return value;
}
