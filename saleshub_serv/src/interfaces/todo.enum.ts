/**
 * 待办枚举
 *
 * 消费方:待办 Service/DTO、生产订单步骤待办联动;
 * 值与 todo 表 CHECK 约束一致;是否完成用通用 YesNo(1-否,2-是)
 */

/** 重要程度:todo.priority */
export enum TodoPriority {
    /** 重要紧急 */
    UrgentImportant = 1,
    /** 重要不紧急 */
    ImportantNotUrgent = 2,
    /** 不重要紧急 */
    NotUrgentImportant = 3,
    /** 不重要不紧急(默认) */
    Normal = 4,
}

/** TodoPriority 合法值列表(@IsIn 校验用) */
export const TODO_PRIORITY_VALUES: number[] = [
    TodoPriority.UrgentImportant,
    TodoPriority.ImportantNotUrgent,
    TodoPriority.NotUrgentImportant,
    TodoPriority.Normal,
];
