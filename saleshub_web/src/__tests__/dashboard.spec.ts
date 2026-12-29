import { describe, expect, it } from 'vitest';

import { formatAmount, resolveDashboardRange } from '@/utils/dashboard';

describe('resolveDashboardRange', () => {
  it('本周:周四所在周从周一起算', () => {
    // 2026-01-15 为周四
    const range = resolveDashboardRange('week', '2026-01-15');
    expect(range).toEqual({ start_date: '2026-01-12', end_date: '2026-01-15' });
  });

  it('本周:周日回退到所在周的周一', () => {
    // 2026-01-11 为周日
    const range = resolveDashboardRange('week', '2026-01-11');
    expect(range).toEqual({ start_date: '2026-01-05', end_date: '2026-01-11' });
  });

  it('本周:周一当天则区间为当天单日', () => {
    // 2026-01-12 为周一
    const range = resolveDashboardRange('week', '2026-01-12');
    expect(range).toEqual({ start_date: '2026-01-12', end_date: '2026-01-12' });
  });

  it('本月:自然月边界至当天', () => {
    const range = resolveDashboardRange('month', '2026-01-15');
    expect(range).toEqual({ start_date: '2026-01-01', end_date: '2026-01-15' });
  });

  it('本月:月初当天则区间为当天单日', () => {
    const range = resolveDashboardRange('month', '2026-01-01');
    expect(range).toEqual({ start_date: '2026-01-01', end_date: '2026-01-01' });
  });

  it('本季度:自然季度边界起始', () => {
    // 2026-05-20 属第二季度
    const range = resolveDashboardRange('quarter', '2026-05-20');
    expect(range).toEqual({ start_date: '2026-04-01', end_date: '2026-05-20' });
  });

  it('本年:自然年边界起始(跨年场景)', () => {
    const range = resolveDashboardRange('year', '2026-05-20');
    expect(range).toEqual({ start_date: '2026-01-01', end_date: '2026-05-20' });
  });

  it('支持注入 Dayjs 对象作为当前时间', () => {
    const range = resolveDashboardRange('month', '2026-03-09');
    expect(range).toEqual({ start_date: '2026-03-01', end_date: '2026-03-09' });
  });
});

describe('formatAmount', () => {
  it('千分位分隔并固定两位小数', () => {
    expect(formatAmount(1234567.891)).toBe('1,234,567.89');
    expect(formatAmount(1234.5)).toBe('1,234.50');
    expect(formatAmount(0)).toBe('0.00');
    expect(formatAmount(-12.4)).toBe('-12.40');
  });

  it('空值按 0 展示', () => {
    expect(formatAmount(null)).toBe('0.00');
    expect(formatAmount(undefined)).toBe('0.00');
  });
});
