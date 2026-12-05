/**
 * 路由注册表 —— **唯一装配点**。
 *
 * 一屏看全所有端点：新人接手时不需要 grep 各 module，
 * 也避免「某个 controller 忘了注册」这种静默失败。
 *
 * 前缀统一 `/api/v1`（docs/02 §5.1）。`/health` 不挂在 v1 下：
 * 负载均衡与 k8s 探针不应该跟着 API 版本走。
 */
import { Router, type Express } from 'express';
import type { Container } from '../container';
import { registerAssistantRoutes } from './assistant.routes';
import { registerConfigRoutes } from './config.routes';
import { registerCultureRoutes } from './culture.routes';
import { registerKnowledgeRoutes } from './knowledge.routes';
import { registerNotificationsRoutes } from './notifications.routes';
import { registerPlansRoutes } from './plans.routes';
import { registerProfileRoutes } from './profile.routes';
import { registerSessionRoutes } from './session.routes';
import { registerTasksRoutes } from './tasks.routes';

/** API 版本前缀。 */
export const API_PREFIX = '/api/v1';

/** 把全部业务路由挂到 app 上。 */
export function registerRoutes(app: Express, container: Container): void {
  const api = Router();

  registerSessionRoutes(api, container);
  registerProfileRoutes(api, container);
  registerConfigRoutes(api, container);
  registerPlansRoutes(api, container);
  registerTasksRoutes(api, container);
  registerNotificationsRoutes(api, container);
  registerAssistantRoutes(api, container);
  registerKnowledgeRoutes(api, container);
  registerCultureRoutes(api, container);

  app.use(API_PREFIX, api);
}
