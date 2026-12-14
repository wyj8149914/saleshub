/**
 * 合同管理枚举
 *
 * 消费方:合同 Service/DTO、前端分类页;
 * 值与 contract 表 CHECK 约束一致
 */

/** 合同分类:contract.category,决定编号前缀与表单字段组 */
export enum ContractCategory {
    /** 收入(字段最全,含合同明细与催款提醒) */
    Income = 1,
    /** 支出 */
    Expense = 2,
    /** 人力(极简登记) */
    Labor = 3,
    /** 资产(极简登记) */
    Asset = 4,
    /** 其他(极简登记) */
    Other = 5,
}

/** ContractCategory 合法值列表(@IsIn 校验用) */
export const CONTRACT_CATEGORY_VALUES: number[] = [
    ContractCategory.Income,
    ContractCategory.Expense,
    ContractCategory.Labor,
    ContractCategory.Asset,
    ContractCategory.Other,
];

/**
 * 分类编号前缀映射
 *
 * 编号格式 {年份}{前缀}-{4位年度序号}(如2026SR-1001);
 * 资产用 ZA 避免与支出 ZC 拼音撞车,区别于现有单据编号(前缀+日期+当日序号)格式
 */
export const CONTRACT_NO_PREFIX: Record<ContractCategory, string> = {
    [ContractCategory.Income]: 'SR',
    [ContractCategory.Expense]: 'ZC',
    [ContractCategory.Labor]: 'RL',
    [ContractCategory.Asset]: 'ZA',
    [ContractCategory.Other]: 'QT',
};

/** 合同状态:contract.contract_status(独立于软删除 status,手动切换) */
export enum ContractBizStatus {
    /** 执行中(创建即此状态) */
    Active = 1,
    /** 已终止 */
    Terminated = 2,
}

/** ContractBizStatus 合法值列表(@IsIn 校验用) */
export const CONTRACT_BIZ_STATUS_VALUES: number[] = [
    ContractBizStatus.Active,
    ContractBizStatus.Terminated,
];

/** 汇款方式:contract.remit_type(支出类专属) */
export enum RemitType {
    /** 对公 */
    Corporate = 1,
    /** 报销 */
    Reimburse = 2,
}

/** RemitType 合法值列表(@IsIn 校验用) */
export const REMIT_TYPE_VALUES: number[] = [RemitType.Corporate, RemitType.Reimburse];

/**
 * 合同子类型固定选项(按分类,可空)
 *
 * 与公司既有合同编号规则表「内容」列一致,不做自由输入
 */
export const CONTRACT_SUB_TYPES: Record<ContractCategory, string[]> = {
    [ContractCategory.Income]: ['销售合同', '服务或咨询合同', '框架协议与订单', '代理分销'],
    [ContractCategory.Expense]: ['采购', '外包或委托开发', '物流', '广告投放'],
    [ContractCategory.Labor]: ['劳动合同', '竞业限制', '保密协议', '实习或劳务', '兼职'],
    [ContractCategory.Asset]: ['房屋租赁', '设备租赁', '商标专利申请与许可'],
    [ContractCategory.Other]: ['合作', '个人名义协议'],
};
