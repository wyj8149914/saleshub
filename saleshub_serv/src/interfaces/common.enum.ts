/**
 * 全局通用枚举
 *
 * - CommonStatus:全系统所有表的 status 通用列约定(1-正常,2-停用软删除)
 * - YesNo:全系统"是否"类标记约定(1-否,2-是,如是否完成/是否默认/是否添加待办)
 * 消费方:各 Service、DTO(@IsIn 校验),值与数据库 CHECK 约束保持一致
 */

/** 通用状态:全系统 status 通用列 */
export enum CommonStatus {
    /** 正常 */
    Normal = 1,
    /** 停用(软删除) */
    Disabled = 2,
}

/** CommonStatus 合法值列表(@IsIn 校验用) */
export const COMMON_STATUS_VALUES: number[] = [CommonStatus.Normal, CommonStatus.Disabled];

/** 是否标记:全系统"是否"类 int 标记列 */
export enum YesNo {
    /** 否 */
    No = 1,
    /** 是 */
    Yes = 2,
}

/** YesNo 合法值列表(@IsIn 校验用) */
export const YES_NO_VALUES: number[] = [YesNo.No, YesNo.Yes];
