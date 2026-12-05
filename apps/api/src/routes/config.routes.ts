/**
 * 配置路由（城市 / 学校）。
 *
 * 公开端点（无需会话）：注册前的引导页要能选城市，此时还没有会话。
 * 本轮所有数据都是 `is_active=false` 的占位值，前端必须显示「待确认」。
 */
import { CityRefSchema, SchoolRefSchema } from '@cm/contracts';
import { Router } from 'express';
import type { Container } from '../container';
import { asyncRoute } from '../middleware/error-handler';

/** 注册配置路由。 */
export function registerConfigRoutes(router: Router, container: Container): void {
  const { repo } = container;

  router.get(
    '/config/cities',
    asyncRoute(async (_req, res) => {
      const cities = await repo.config.listCities();
      res.status(200).json({
        cities: cities.map((city) =>
          CityRefSchema.parse({
            id: city.id,
            name_en: city.name_en,
            name_zh: city.name_zh,
            country_code: city.country_code,
            timezone: city.timezone,
            is_active: city.is_active,
          }),
        ),
      });
    }),
  );

  router.get(
    '/config/schools',
    asyncRoute(async (_req, res) => {
      const schools = await repo.config.listSchools();
      res.status(200).json({
        schools: schools.map((school) =>
          SchoolRefSchema.parse({
            id: school.id,
            city_id: school.city_id,
            name_en: school.name_en,
            name_zh: school.name_zh,
            intl_office_url: school.intl_office_url,
            verification_status: school.verification_status,
            last_verified_at: school.last_verified_at === null ? null : school.last_verified_at.toISOString(),
            is_active: school.is_active,
          }),
        ),
      });
    }),
  );
}
