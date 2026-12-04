import { describe, it, expect } from 'vitest';

import {
  calcItemAmount,
  calcTotalAmount,
  defaultOrderTitle,
  formatAmount,
  validateQuoteItems,
} from '@/utils/quote';
import type { QuoteFormItemRow } from '@/utils/quote';

/** 构造明细行 */
function makeRow(overrides: Partial<QuoteFormItemRow> = {}): QuoteFormItemRow {
  return { product_name: '底电池半成品', quantity: 10, price: 5, ...overrides };
}

describe('calcItemAmount', () => {
  it('行金额 = 数量×单价', () => {
    expect(calcItemAmount(2000, 7)).toBe(14000);
  });

  it('以分为单位计算,规避浮点误差', () => {
    expect(calcItemAmount(3, 0.1)).toBe(0.3);
    expect(calcItemAmount(1, 19.9)).toBe(19.9);
  });

  it('数量/单价非法时返回 0', () => {
    expect(calcItemAmount(undefined, 5)).toBe(0);
    expect(calcItemAmount(0, 5)).toBe(0);
    expect(calcItemAmount(-1, 5)).toBe(0);
    expect(calcItemAmount(10, undefined)).toBe(0);
    expect(calcItemAmount(10, -1)).toBe(0);
  });
});

describe('calcTotalAmount', () => {
  it('总金额 = 明细行金额合计,两位小数字符串', () => {
    expect(calcTotalAmount([makeRow({ quantity: 2000, price: 7 })])).toBe('14000.00');
    expect(calcTotalAmount([makeRow(), makeRow({ quantity: 1, price: 0.2 })])).toBe('50.20');
  });

  it('空明细合计为 0.00', () => {
    expect(calcTotalAmount([])).toBe('0.00');
  });
});

describe('formatAmount', () => {
  it('数字与字符串统一保留两位小数', () => {
    expect(formatAmount(14000)).toBe('14000.00');
    expect(formatAmount('7.5')).toBe('7.50');
  });

  it('非法输入返回 0.00', () => {
    expect(formatAmount('abc')).toBe('0.00');
    expect(formatAmount(Number.NaN)).toBe('0.00');
  });
});

describe('validateQuoteItems', () => {
  it('空明细提示至少一行', () => {
    expect(validateQuoteItems([])).toBe('报价明细至少填写一行');
  });

  it('逐行返回第一条错误', () => {
    expect(validateQuoteItems([makeRow({ product_name: '  ' })])).toBe('第1行：请输入产品名称');
    expect(validateQuoteItems([makeRow(), makeRow({ quantity: 0 })])).toBe('第2行：数量必须大于0');
    expect(validateQuoteItems([makeRow({ quantity: 1.5 })])).toBe('第1行：数量必须为整数');
    expect(validateQuoteItems([makeRow({ price: undefined })])).toBe('第1行：请输入不小于0的单价');
    expect(validateQuoteItems([makeRow({ price: -0.01 })])).toBe('第1行：请输入不小于0的单价');
  });

  it('全部合法返回 null', () => {
    expect(validateQuoteItems([makeRow(), makeRow({ product_name: '面片', quantity: 1, price: 0 })])).toBeNull();
  });
});

describe('defaultOrderTitle', () => {
  it('默认 = 客户名称-首个产品名称', () => {
    expect(defaultOrderTitle('广东明阳', '底电池半成品')).toBe('广东明阳-底电池半成品');
  });

  it('无产品名称时回退为 客户名称-销售订单', () => {
    expect(defaultOrderTitle('广东明阳')).toBe('广东明阳-销售订单');
    expect(defaultOrderTitle('广东明阳', '  ')).toBe('广东明阳-销售订单');
  });

  it('最长 100 字符', () => {
    const long = 'A'.repeat(120);
    expect(defaultOrderTitle(long).length).toBe(100);
  });
});
