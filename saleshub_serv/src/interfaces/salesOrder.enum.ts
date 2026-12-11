/**
 * 销售订单枚举
 *
 * 消费方:销售订单 Service/DTO、报价单成交生成订单、生产订单发货回写;
 * 值与 sales_order 表 CHECK 约束一致
 */

/** 订单状态:sales_order.order_status */
export enum OrderStatus {
    /** 未完成(创建后/生产发货中,尚未发货完成) */
    PendingDelivery = 1,
    /** 已发货(生产订单出库并发货后置此状态) */
    Delivered = 2,
    /** 已完成 */
    Completed = 3,
    /** 已取消(终态) */
    Cancelled = 4,
}

/** OrderStatus 合法值列表(@IsIn 校验用) */
export const ORDER_STATUS_VALUES: number[] = [
    OrderStatus.PendingDelivery,
    OrderStatus.Delivered,
    OrderStatus.Completed,
    OrderStatus.Cancelled,
];

/** 收款状态:sales_order.pay_status(由已收/订单金额推导落库) */
export enum PayStatus {
    /** 未收款 */
    Unpaid = 1,
    /** 部分收款 */
    Partial = 2,
    /** 已收款 */
    Paid = 3,
}

/** PayStatus 合法值列表(@IsIn 校验用) */
export const PAY_STATUS_VALUES: number[] = [PayStatus.Unpaid, PayStatus.Partial, PayStatus.Paid];
