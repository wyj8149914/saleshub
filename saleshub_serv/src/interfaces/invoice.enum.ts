/**
 * 发票枚举
 *
 * 消费方:发票 Service/DTO、销售订单关联发票校验、支出费用单关联;
 * 值与 invoice 表 CHECK 约束一致
 *
 * 注:is_tax_filed(报税)/is_reimbursed(报销)标志的 1/2 语义存在上下文差异,
 *     待单独梳理语义后再枚举化,本次不纳入
 */

/** 进销项方向:invoice.invoice_direction */
export enum InvoiceDirection {
    /** 进项发票(收票) */
    Input = 1,
    /** 销项发票(开票) */
    Output = 2,
}

/** InvoiceDirection 合法值列表(@IsIn 校验用) */
export const INVOICE_DIRECTION_VALUES: number[] = [InvoiceDirection.Input, InvoiceDirection.Output];
