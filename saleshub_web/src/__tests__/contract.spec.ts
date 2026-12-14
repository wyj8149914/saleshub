import { describe, it, expect } from 'vitest';

import { formatToday, getRemindState, validateContractItems, REMIND_WINDOW_DAYS } from '@/utils/contract';
import type { ContractFormItemRow } from '@/utils/contract';
import { ContractStatus } from '@/types/contract';

/** 构造明细行 */
function makeRow(overrides: Partial<ContractFormItemRow> = {}): ContractFormItemRow {
  return { product_name: '底电池', product_code: 'P001', sn_codes: [], ...overrides };
}

describe('getRemindState', () => {
  const today = '2026-12-14';

  it('已终止合同不显示提醒(即使已过期)', () => {
    const state = getRemindState('2026-01-01', ContractStatus.TERMINATED, today);
    expect(state.type).toBe('none');
    expect(state.text).toBe('');
  });

  it('预催款日期未填或非法不显示提醒', () => {
    expect(getRemindState(null, ContractStatus.ACTIVE, today).type).toBe('none');
    expect(getRemindState('', ContractStatus.ACTIVE, today).type).toBe('none');
    expect(getRemindState('2026/01/01', ContractStatus.ACTIVE, today).type).toBe('none');
    expect(getRemindState('2026-13-01', ContractStatus.ACTIVE, today).type).toBe('none');
  });

  it('窗口外(15天以上)不显示提醒', () => {
    const far = '2027-01-01';
    expect(getRemindState(far, ContractStatus.ACTIVE, today).type).toBe('none');
    // 恰好第16天(剩余16天)在窗口外
    const beyond = '2026-12-31';
    expect(getRemindState(beyond, ContractStatus.ACTIVE, today).type).toBe('none');
    expect(getRemindState(beyond, ContractStatus.ACTIVE, today).days).toBe(0);
  });

  it('窗口内未到期显示 soon,tooltip 为剩余天数', () => {
    // 2026-12-14 + 15 天 = 2026-12-29,恰在窗口内(剩余15天)
    const state = getRemindState('2026-12-29', ContractStatus.ACTIVE, today);
    expect(state.type).toBe('soon');
    expect(state.days).toBe(REMIND_WINDOW_DAYS);
    expect(state.text).toBe('距预催款日期还有 15 天');

    const state5 = getRemindState('2026-12-19', ContractStatus.ACTIVE, today);
    expect(state5.type).toBe('soon');
    expect(state5.text).toBe('距预催款日期还有 5 天');
  });

  it('预催款日期为当天提示「预催款日期为今天」', () => {
    const state = getRemindState(today, ContractStatus.ACTIVE, today);
    expect(state.type).toBe('soon');
    expect(state.text).toBe('预催款日期为今天');
  });

  it('已过期显示 overdue,tooltip 为已过天数', () => {
    const state = getRemindState('2026-12-10', ContractStatus.ACTIVE, today);
    expect(state.type).toBe('overdue');
    expect(state.days).toBe(4);
    expect(state.text).toBe('预催款日期已过 4 天');
  });

  it('跨年日期按日历日计算', () => {
    const state = getRemindState('2027-01-02', ContractStatus.ACTIVE, '2026-12-20');
    expect(state.type).toBe('soon');
    expect(state.days).toBe(13);
  });
});

describe('formatToday', () => {
  it('按本地时区输出 YYYY-MM-DD', () => {
    expect(formatToday(new Date(2026, 11, 14))).toBe('2026-12-14');
    // 月/日补零
    expect(formatToday(new Date(2026, 2, 5))).toBe('2026-03-05');
  });
});

describe('validateContractItems', () => {
  it('全部合法返回 null', () => {
    expect(validateContractItems([makeRow()])).toBeNull();
    expect(validateContractItems([])).toBeNull();
    // SN 码与产品编码均为选填
    expect(validateContractItems([makeRow({ product_code: '', sn_codes: [] })])).toBeNull();
  });

  it('产品名称空白返回行级错误', () => {
    expect(validateContractItems([makeRow({ product_name: '  ' })])).toBe('第1行：请输入产品名称');
    expect(validateContractItems([makeRow(), makeRow({ product_name: '' })])).toBe('第2行：请输入产品名称');
  });

  it('SN 码含空白串返回错误', () => {
    expect(validateContractItems([makeRow({ sn_codes: ['SN1', ' '] })])).toBe('第1行：SN 码不能为空');
  });
});
