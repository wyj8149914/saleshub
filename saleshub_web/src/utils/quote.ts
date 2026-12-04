/**
 * 报价单前端纯函数工具:明细校验、金额计算与默认订单名称
 * 供报价单表单、成交确认弹窗与单元测试复用,不依赖组件与网络
 */

/** 表单内明细行(数量/单价可空表示未填) */
export interface QuoteFormItemRow {
  product_name: string;
  quantity?: number;
  price?: number;
}

/**
 * 行金额 = 数量×单价(元)
 * 以分为单位计算,避免浮点误差;数量/单价非法时返回 0
 */
export function calcItemAmount(quantity?: number, price?: number): number {
  if (!quantity || quantity <= 0) {
    return 0;
  }
  if (price === undefined || price === null || price < 0) {
    return 0;
  }
  return Math.round(quantity * price * 100) / 100;
}

/**
 * 总金额 = 明细行金额合计
 * 以分为单位累加,避免浮点误差;返回两位小数字符串
 */
export function calcTotalAmount(items: QuoteFormItemRow[]): string {
  let totalCent = 0;
  for (const item of items) {
    totalCent += Math.round(calcItemAmount(item.quantity, item.price) * 100);
  }
  return (totalCent / 100).toFixed(2);
}

/**
 * 金额展示格式:保留两位小数,非法输入返回 0.00
 */
export function formatAmount(value: number | string): string {
  const num = Number(value);
  return Number.isFinite(num) ? num.toFixed(2) : '0.00';
}

/**
 * 报价明细行校验:返回第一条错误消息,全部合法返回 null
 * 规则:至少一行;产品名称必填;数量为正整数;单价不为负且已填
 */
export function validateQuoteItems(items: QuoteFormItemRow[]): string | null {
  if (!items.length) {
    return '报价明细至少填写一行';
  }
  let index = 0;
  for (const row of items) {
    index += 1;
    const label = `第${index}行`;
    if (!row.product_name.trim()) {
      return `${label}：请输入产品名称`;
    }
    if (!row.quantity || row.quantity <= 0) {
      return `${label}：数量必须大于0`;
    }
    if (!Number.isInteger(row.quantity)) {
      return `${label}：数量必须为整数`;
    }
    if (row.price === undefined || row.price === null || row.price < 0) {
      return `${label}：请输入不小于0的单价`;
    }
  }
  return null;
}

/**
 * 成交确认弹窗的默认订单名称:{客户名称}-{首个产品名称}
 * 无产品名称时回退为 {客户名称}-销售订单;最长 100 字符(与后端订单名称长度一致)
 */
export function defaultOrderTitle(customerName: string, firstProductName?: string): string {
  const product = firstProductName?.trim();
  const title = product
    ? `${customerName}-${product}`
    : `${customerName}-销售订单`;
  return title.slice(0, 100);
}
