/**
 * AI 助手路由。
 *
 * 本轮 provider 是确定性 stub（不接真 LLM），但**接口形状与护栏是真**：
 * 前端可以照常接，QA 可以对 `answer_mode` / `citations` / `guardrail` 做断言。
 * 换真 provider 时只需替换 `AssistantService.composeAnswer` 的内部实现。
 */
import { ConversationCreateRequestSchema, MessageRequestSchema } from '@cm/contracts';
import { Router } from 'express';
import type { Container } from '../container';
import { asyncRoute } from '../middleware/error-handler';
import { requireSession, userIdOf } from '../middleware/session';

/** 查询参数里的 limit：只在是正整数时有意义，其余一律当未传（用默认值）。 */
function asLimit(value: unknown): number | undefined {
  const raw = typeof value === 'string' ? Number(value) : NaN;
  return Number.isInteger(raw) && raw > 0 ? Math.min(raw, 100) : undefined;
}

/** 注册助手路由。 */
export function registerAssistantRoutes(router: Router, container: Container): void {
  const { services } = container;

  router.post(
    '/assistant/message',
    requireSession,
    asyncRoute(async (req, res) => {
      const request = MessageRequestSchema.parse(req.body);
      const answer = await services.assistant.message(userIdOf(req), request);
      res.status(200).json(answer);
    }),
  );

  router.post(
    '/assistant/conversations',
    requireSession,
    asyncRoute(async (req, res) => {
      const request = ConversationCreateRequestSchema.parse(req.body);
      const conversation = await services.assistant.createConversation(userIdOf(req), request);
      res.status(201).json({ conversation });
    }),
  );

  router.get(
    '/assistant/conversations',
    requireSession,
    asyncRoute(async (req, res) => {
      const taskId = typeof req.query['task_id'] === 'string' ? req.query['task_id'] : undefined;
      const result = await services.assistant.listConversations(userIdOf(req), {
        task_id: taskId ?? null,
        limit: asLimit(req.query['limit']),
      });
      res.status(200).json(result);
    }),
  );

  router.get(
    '/assistant/conversations/:id',
    requireSession,
    asyncRoute(async (req, res) => {
      const id = req.params['id'];
      if (typeof id !== 'string' || id.length === 0) {
        throw new Error('route parameter is missing');
      }
      // 越权与不存在都走 404（仓储层已按 user_id 过滤，这里不区分，避免探测）
      const history = await services.assistant.conversationHistory(userIdOf(req), id, {
        limit: asLimit(req.query['limit']),
      });
      res.status(200).json(history);
    }),
  );
}
