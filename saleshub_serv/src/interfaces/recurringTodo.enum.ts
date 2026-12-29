/**
 * 周期待办枚举
 *
 * 消费方:周期待办 Service/DTO;值与 recurring_todo 表 CHECK 约束一致;
 * 是否启用/软删状态复用通用 CommonStatus(1-正常/启用,2-停用/删除)
 */

/** 生成周期:recurring_todo.cycle_type */
export enum RecurringCycleType {
    /** 每周(周一至周日,截止周日) */
    Weekly = 1,
    /** 每月(自然月,截止月末最后一天) */
    Monthly = 2,
    /** 每季(自然季,1-3月为第1季度,截止季末最后一天) */
    Quarterly = 3,
    /** 每年(自然年,截止12月31日) */
    Yearly = 4,
}

/** RecurringCycleType 合法值列表(@IsIn 校验用) */
export const RECURRING_CYCLE_TYPE_VALUES: number[] = [
    RecurringCycleType.Weekly,
    RecurringCycleType.Monthly,
    RecurringCycleType.Quarterly,
    RecurringCycleType.Yearly,
];
