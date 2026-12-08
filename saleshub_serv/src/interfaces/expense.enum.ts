/**
 * 支出费用枚举
 *
 * 消费方:支出费用 Service/DTO;
 * 值与 expense 表 CHECK 约束一致
 *
 * 注:费用分类字典(1~6/99)属业务字典而非状态标记,暂保留 DTO 内联定义,不纳入本次枚举化
 */

/** 费用类型:expense.expense_type */
export enum ExpenseType {
    /** 有发票采购 */
    WithInvoice = 1,
    /** 无发票支出 */
    WithoutInvoice = 2,
}

/** ExpenseType 合法值列表(@IsIn 校验用) */
export const EXPENSE_TYPE_VALUES: number[] = [ExpenseType.WithInvoice, ExpenseType.WithoutInvoice];
