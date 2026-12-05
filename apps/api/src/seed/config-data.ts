/**
 * 城市与学校占位数据（ADR-011：一切配置化，代码内零硬编码）。
 *
 * 全部 `is_active=false` + `verification_status='unverified'`：
 * 本轮没有人工核验流程，界面必须显示「待确认」，不允许出现「官方已核验」的错觉。
 */
import type { CityRecord, SchoolRecord } from '../repos/types';

/** 试点城市（未激活：前端显示「待确认」）。 */
export const CITY_SEEDS: CityRecord[] = [
  {
    id: 'beijing',
    name_en: 'Beijing',
    name_zh: '北京',
    country_code: 'CN',
    timezone: 'Asia/Shanghai',
    is_active: false,
  },
  {
    id: 'shanghai',
    name_en: 'Shanghai',
    name_zh: '上海',
    country_code: 'CN',
    timezone: 'Asia/Shanghai',
    is_active: false,
  },
  {
    id: 'guangzhou',
    name_en: 'Guangzhou',
    name_zh: '广州',
    country_code: 'CN',
    timezone: 'Asia/Shanghai',
    is_active: false,
  },
];

/** 学校（未激活：国际学生办公室链接尚未核验）。 */
export const SCHOOL_SEEDS: SchoolRecord[] = [
  {
    id: 'tsinghua',
    city_id: 'beijing',
    name_en: 'Tsinghua University',
    name_zh: '清华大学',
    intl_office_url: 'https://www.tsinghua.edu.cn/en/',
    verification_status: 'unverified',
    last_verified_at: null,
    is_active: false,
  },
  {
    id: 'fudan',
    city_id: 'shanghai',
    name_en: 'Fudan University',
    name_zh: '复旦大学',
    intl_office_url: 'https://www.fudan.edu.cn/en/',
    verification_status: 'unverified',
    last_verified_at: null,
    is_active: false,
  },
];
