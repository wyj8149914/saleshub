/**
 * 报价单枚举
 *
 * 消费方:报价单 Service/DTO、成交生成销售订单联动;
 * 值与 quotation 表 CHECK 约束一致
 */

/** 业务状态:quotation.biz_status */
export enum QuotationBizStatus {
    /** 已报价(创建即此状态) */
    Quoted = 1,
    /** 成交(自动生成销售订单) */
    Success = 2,
    /** 未成交 */
    Failed = 3,
}

/** QuotationBizStatus 合法值列表(@IsIn 校验用) */
export const QUOTATION_BIZ_STATUS_VALUES: number[] = [
    QuotationBizStatus.Quoted,
    QuotationBizStatus.Success,
    QuotationBizStatus.Failed,
];
