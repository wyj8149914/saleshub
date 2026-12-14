/**
 * 合同管理前端纯函数工具:催款提醒三态计算与明细行校验
 * 供合同列表、详情抽屉与单元测试复用,不依赖组件与网络
 */
import dayjs, { type Dayjs } from 'dayjs';
import { ContractStatus } from '@/types/contract';

/** 催款提醒三态:none-不显示,soon-即将到期(15天窗口内未过期),overdue-已过期 */
export type RemindStateType = 'none' | 'soon' | 'overdue';

/** 催款提醒窗口天数:距预催款日期不足15天开始提醒 */
export const REMIND_WINDOW_DAYS = 15;

/** 催款提醒状态 */
export interface RemindState {
  /** 提醒类型 */
  type: RemindStateType;
  /**
   * 相对天数语义:soon 为剩余天数(0-15),overdue 为已过天数(>0),none 恒为 0
   */
  days: number;
  /** tooltip 提示文案 */
  text: string;
}

/**
 * 校验 YYYY-MM-DD 日期格式并解析(非 ISO 格式一律拒绝)
 * 返回 dayjs 实例,格式不符或日期不存在(如2026-02-31)返回 null
 */
function parseDay(date: string): Dayjs | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return null;
  }
  const parsed = dayjs(date);
  return parsed.isValid() ? parsed : null;
}

/** 当天日期,YYYY-MM-DD(本地时区) */
export function formatToday(now: Date = new Date()): string {
  return dayjs(now).format('YYYY-MM-DD');
}

/**
 * 催款提醒三态计算(纯前端,无后端定时任务):
 * - 仅执行中合同计算;已终止合同不显示
 * - 预催款日期未填不显示
 * - 0 ≤ 剩余天数 ≤ 15 → soon(橙色感叹号),tooltip「距预催款日期还有 N 天」;剩余 0 天提示「预催款日期为今天」
 * - 已过期 → overdue(红色感叹号),tooltip「预催款日期已过 N 天」,持续显示直至终止
 *
 * @param remindDate 预催款日期,YYYY-MM-DD
 * @param contractStatus 合同状态:1-执行中,2-已终止
 * @param today 参照日期,YYYY-MM-DD,默认本地当天
 */
export function getRemindState(
  remindDate: string | null | undefined,
  contractStatus: number,
  today: string = formatToday(),
): RemindState {
  if (contractStatus !== ContractStatus.ACTIVE) {
    return { type: 'none', days: 0, text: '' };
  }
  const remind = remindDate ? parseDay(remindDate) : null;
  const base = parseDay(today);
  if (remind === null || base === null) {
    return { type: 'none', days: 0, text: '' };
  }

  // 日历日差:同按本地零点解析,round 修正跨夏令时地区的时差漂移
  const diffDays = Math.round(remind.startOf('day').diff(base.startOf('day')) / 86400000);
  if (diffDays < 0) {
    const days = -diffDays;
    return { type: 'overdue', days, text: `预催款日期已过 ${days} 天` };
  }
  if (diffDays <= REMIND_WINDOW_DAYS) {
    if (diffDays === 0) {
      return { type: 'soon', days: 0, text: '预催款日期为今天' };
    }
    return { type: 'soon', days: diffDays, text: `距预催款日期还有 ${diffDays} 天` };
  }
  return { type: 'none', days: 0, text: '' };
}

/** 表单内明细行(SN 码逐个录入) */
export interface ContractFormItemRow {
  product_name: string;
  product_code: string;
  sn_codes: string[];
}

/**
 * 合同明细行校验:返回第一条错误消息,全部合法返回 null
 * 规则:产品名称行内必填;产品编码/SN 码选填;SN 码不允许空白串
 */
export function validateContractItems(items: ContractFormItemRow[]): string | null {
  let index = 0;
  for (const row of items) {
    index += 1;
    const label = `第${index}行`;
    if (!row.product_name.trim()) {
      return `${label}：请输入产品名称`;
    }
    if (row.sn_codes.some((sn) => !sn.trim())) {
      return `${label}：SN 码不能为空`;
    }
  }
  return null;
}
