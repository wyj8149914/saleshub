import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';

/** 看板时间预设:custom 表示用户自定义区间(不走预设解析) */
export type DashboardDatePreset = 'week' | 'month' | 'quarter' | 'year' | 'custom';

/** 可解析的预设(自定义区间由日期选择器直接给出,无需解析) */
export type DashboardDatePresetKey = Exclude<DashboardDatePreset, 'custom'>;

/** 统计日期区间(闭区间,YYYY-MM-DD) */
export interface DashboardDateRange {
  start_date: string;
  end_date: string;
}

/**
 * 解析看板预设时间区间(纯函数,"本周/本月/本季度/本年" → 起止日期)
 *
 * - 本周:自然周一起始(显式按星期一回退计算,不依赖全局 dayjs locale)
 * - 本月/本季度/本年:自然月/季/年边界起始
 * - 结束日期一律为当前日期(本月 = 月初至今)
 *
 * @param preset 预设名
 * @param now 当前时间(可注入固定值便于测试,默认取现在)
 */
export function resolveDashboardRange(
  preset: DashboardDatePresetKey,
  now: Dayjs | string = dayjs(),
): DashboardDateRange {
  const today = dayjs(now);
  let start: Dayjs;
  switch (preset) {
    case 'week': {
      // day():0-周日,1-周一……6-周六;周一偏移 = (星期几 + 6) % 7
      const mondayOffset = (today.day() + 6) % 7;
      start = today.subtract(mondayOffset, 'day');
      break;
    }
    case 'month':
      start = today.startOf('month');
      break;
    case 'quarter': {
      // 自然季度起始:按月份回退到季度首月再取月首(不依赖 quarterOfYear 插件)
      const quarterStartMonth = Math.floor(today.month() / 3) * 3;
      start = today.month(quarterStartMonth).startOf('month');
      break;
    }
    case 'year':
      start = today.startOf('year');
      break;
  }
  return {
    start_date: start.format('YYYY-MM-DD'),
    end_date: today.format('YYYY-MM-DD'),
  };
}

/**
 * 金额格式化:千分位分隔 + 固定两位小数(空值按 0 展示)
 *
 * @param value 金额数值
 */
export function formatAmount(value: number | null | undefined): string {
  return (value ?? 0).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
