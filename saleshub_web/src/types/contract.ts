// ============ 合同管理 枚举与标签 ============

/** 是否标记:1-否,2-是(与后端 YesNo 约定一致) */
export enum YesNo {
  /** 否 */
  NO = 1,
  /** 是 */
  YES = 2,
}

/** 合同分类:决定编号前缀与表单字段组 */
export enum ContractCategory {
  /** 收入(字段最全,含合同明细与催款提醒) */
  INCOME = 1,
  /** 支出 */
  EXPENSE = 2,
  /** 人力(极简登记) */
  LABOR = 3,
  /** 资产(极简登记) */
  ASSET = 4,
  /** 其他(极简登记) */
  OTHER = 5,
}

/** 合同分类中文标签映射 */
export const CONTRACT_CATEGORY_LABELS: Record<number, string> = {
  [ContractCategory.INCOME]: '收入',
  [ContractCategory.EXPENSE]: '支出',
  [ContractCategory.LABOR]: '人力',
  [ContractCategory.ASSET]: '资产',
  [ContractCategory.OTHER]: '其他',
};

/** 合同状态:独立于软删除,手动切换 */
export enum ContractStatus {
  /** 执行中(创建即此状态) */
  ACTIVE = 1,
  /** 已终止 */
  TERMINATED = 2,
}

/** 合同状态中文标签映射 */
export const CONTRACT_STATUS_LABELS: Record<number, string> = {
  [ContractStatus.ACTIVE]: '执行中',
  [ContractStatus.TERMINATED]: '已终止',
};

/** 合同状态标签颜色映射 */
export const CONTRACT_STATUS_COLORS: Record<number, string> = {
  [ContractStatus.ACTIVE]: 'blue',
  [ContractStatus.TERMINATED]: 'default',
};

/** 汇款方式(支出类专属) */
export enum RemitType {
  /** 对公 */
  CORPORATE = 1,
  /** 报销 */
  REIMBURSE = 2,
}

/** 汇款方式中文标签映射 */
export const REMIT_TYPE_LABELS: Record<number, string> = {
  [RemitType.CORPORATE]: '对公',
  [RemitType.REIMBURSE]: '报销',
};

/** 是否类字段中文标签(是否开票/是否收票/电子合同/纸质合同) */
export const YES_NO_LABELS: Record<number, string> = {
  [YesNo.NO]: '否',
  [YesNo.YES]: '是',
};

/**
 * 合同子类型固定选项(按分类,可空)
 * 与公司既有合同编号规则表「内容」列一致,不做自由输入
 */
export const CONTRACT_SUB_TYPES: Record<number, string[]> = {
  [ContractCategory.INCOME]: ['销售合同', '服务或咨询合同', '框架协议与订单', '代理分销'],
  [ContractCategory.EXPENSE]: ['采购', '外包或委托开发', '物流', '广告投放'],
  [ContractCategory.LABOR]: ['劳动合同', '竞业限制', '保密协议', '实习或劳务', '兼职'],
  [ContractCategory.ASSET]: ['房屋租赁', '设备租赁', '商标专利申请与许可'],
  [ContractCategory.OTHER]: ['合作', '个人名义协议'],
};

// ============ 合同数据结构 ============

/** 合同明细行(服务端返回,仅收入类) */
export interface ContractItem {
  /** 明细行主键 UUID(无连字符,32 位) */
  item_id: string;
  /** 排序号,从 0 开始 */
  sort_order: number;
  /** 产品名称 */
  product_name: string;
  /** 产品编码,可能为 null */
  product_code: string | null;
  /** SN 码数组,可能为 null */
  sn_codes: string[] | null;
}

/** 合同列表项 */
export interface ContractListItem {
  /** 合同主键 UUID(无连字符,32 位) */
  contract_id: string;
  /** 合同编号,格式 年份+分类前缀-4位年度序号(如 2026SR-1001) */
  contract_no: string;
  /** 子类型,可能为 null */
  sub_type: string | null;
  /** 描述(合同名称/摘要) */
  description: string;
  /** 对方单位(收入/支出类),可能为 null */
  counterparty: string | null;
  /** 签订日期,YYYY-MM-DD */
  sign_date: string;
  /** 终止日期(收入/支出类),可能为 null */
  end_date: string | null;
  /** 预结束日(收入类),可能为 null */
  planned_end_date: string | null;
  /** 合同总额含税(收入/支出类),数字字符串,可能为 null */
  total_amount: string | null;
  /** 预催款日期(收入类),YYYY-MM-DD,可能为 null */
  remind_date: string | null;
  /** 合同状态:1-执行中,2-已终止 */
  contract_status: number;
  /** 创建时间,YYYY-MM-DD HH24:MI:SS 格式字符串 */
  create_time: string;
}

/** 合同分页列表 datas */
export interface ContractPageData {
  total: number;
  items: ContractListItem[];
}

/** 合同列表查询参数 */
export interface ContractListQuery {
  pageIndex: number;
  pageSize: number;
  /** 合同分类:1-收入,2-支出,3-人力,4-资产,5-其他(必填,页面固定传入) */
  category: number;
  /** 合同状态筛选:1-执行中,2-已终止(可选) */
  contract_status?: number;
  /** 关键字,对编号/对方单位/描述模糊匹配(可选) */
  keyword?: string;
}

/** 附件文件信息(详情返回,含可预览地址) */
export interface ContractAttachment {
  /** 文件登记表 relation_id */
  relation_id: string;
  /** 原始文件名 */
  file_name: string;
  /** 预览/下载地址(MinIO 公开 URL) */
  url: string;
}

/** 已绑发票摘要(详情返回,按绑定顺序) */
export interface ContractInvoiceBrief {
  /** 发票主键 ID */
  invoice_id: string;
  /** 发票号码 */
  invoice_number: string;
  /** 开票日期,YYYY-MM-DD,可能为 null */
  invoice_date: string | null;
  /** 价税合计,数字字符串,可能为 null */
  total_amount: string | null;
  /** 销售方名称,可能为 null */
  seller_name: string | null;
  /** 购买方名称,可能为 null */
  buyer_name: string | null;
}

/** 可绑定候选发票(未被任何正常合同绑定的发票摘要) */
export interface ContractCandidateInvoice {
  /** 发票主键 ID */
  invoice_id: string;
  /** 发票号码 */
  invoice_number: string;
  /** 发票详细类型描述,可能为 null */
  sub_type_desc: string | null;
  /** 价税合计,数字字符串,可能为 null */
  total_amount: string | null;
  /** 开票日期,YYYY-MM-DD,可能为 null */
  invoice_date: string | null;
  /** 销售方名称,可能为 null */
  seller_name: string | null;
  /** 购买方名称,可能为 null */
  buyer_name: string | null;
}

/** 未绑定发票列表查询参数 */
export interface ContractUnboundInvoiceQuery {
  pageIndex: number;
  pageSize: number;
  /** 合同分类:1-收入(查销项),2-支出(查进项) */
  category: number;
  /** 关键字,对发票号码/销售方/购买方模糊匹配(可选) */
  keyword?: string;
}

/** 未绑定发票列表 datas(服务端分页) */
export interface ContractUnboundInvoiceListData {
  total: number;
  items: ContractCandidateInvoice[];
}

/** 合同详情(全部业务字段 + 明细/附件/已绑发票摘要) */
export interface ContractDetail extends ContractListItem {
  /** 合同分类:1-收入,2-支出,3-人力,4-资产,5-其他 */
  category: number;
  /** 创建人用户 ID */
  user_id: string;
  /** 联系人(收入/支出类),可能为 null */
  contact_name: string | null;
  /** 联系方式(收入/支出类),可能为 null */
  contact_phone: string | null;
  /** 预付金额,数字字符串,可能为 null */
  prepay_amount: string | null;
  /** 终付金额,数字字符串,可能为 null */
  final_amount: string | null;
  /** 发票要求(收入类,自由文本),可能为 null */
  invoice_requirement: string | null;
  /** 是否开票(收入类):1-否,2-是,可能为 null */
  is_invoiced: number | null;
  /** 汇款方式(支出类):1-对公,2-报销,可能为 null */
  remit_type: number | null;
  /** 是否收票(支出类):1-否,2-是,可能为 null */
  is_invoice_received: number | null;
  /** 是否电子合同:1-否,2-是 */
  is_electronic: number;
  /** 是否纸质合同:1-否,2-是 */
  is_paper: number;
  /** 备注,可能为 null */
  remark: string | null;
  /** 关联发票 ID 数组,可能为 null */
  invoice_ids: string[] | null;
  /** 更新时间,YYYY-MM-DD HH24:MI:SS 格式字符串 */
  update_time: string;
  /** 合同明细行(仅收入类,按排序号升序) */
  items: ContractItem[];
  /** 附件(含可预览地址) */
  attachments: ContractAttachment[];
  /** 已绑发票摘要(按绑定顺序) */
  invoices: ContractInvoiceBrief[];
}

/** 新建合同结果 datas(编号服务端生成) */
export interface ContractCreateResult {
  contract_id: string;
  contract_no: string;
}

// ============ 合同提交参数 ============

/** 合同明细行提交参数(仅收入类) */
export interface ContractItemPayload {
  /** 产品名称,行内必填 */
  product_name: string;
  /** 产品编码(可选) */
  product_code?: string;
  /** SN 码数组(可选) */
  sn_codes?: string[];
}

/** 新建合同请求参数(编号服务端生成;分类专属字段归属由服务端校验) */
export interface ContractCreatePayload {
  /** 创建人用户 ID */
  user_id: string;
  /** 合同分类:1-收入,2-支出,3-人力,4-资产,5-其他 */
  category: number;
  /** 子类型(可选,须为该分类固定枚举) */
  sub_type?: string;
  /** 描述(必填) */
  description: string;
  /** 签订日期,YYYY-MM-DD */
  sign_date: string;
  /** 对方单位(收入/支出类) */
  counterparty?: string;
  /** 联系人(收入/支出类) */
  contact_name?: string;
  /** 联系方式(收入/支出类) */
  contact_phone?: string;
  /** 预付金额(收入/支出类) */
  prepay_amount?: number;
  /** 终付金额(收入/支出类) */
  final_amount?: number;
  /** 合同总额含税(收入/支出类) */
  total_amount?: number;
  /** 发票要求(收入类,自由文本) */
  invoice_requirement?: string;
  /** 终止日期(收入/支出类) */
  end_date?: string;
  /** 预结束日(收入类) */
  planned_end_date?: string;
  /** 预催款日期(收入类) */
  remind_date?: string;
  /** 是否开票(收入类):1-否,2-是 */
  is_invoiced?: number;
  /** 汇款方式(支出类):1-对公,2-报销 */
  remit_type?: number;
  /** 是否收票(支出类):1-否,2-是 */
  is_invoice_received?: number;
  /** 是否电子合同:1-否,2-是 */
  is_electronic?: number;
  /** 是否纸质合同:1-否,2-是 */
  is_paper?: number;
  /** 附件文件 ID 数组(可选) */
  attachments?: string[];
  /** 合同明细行(仅收入类,可为空) */
  items?: ContractItemPayload[];
  /** 备注(可选) */
  remark?: string;
}

/** 修改合同请求参数(分类/编号不可改;items 传入整单替换;attachments 传入整组替换) */
export interface ContractUpdatePayload {
  /** 操作人用户 ID */
  user_id: string;
  contract_id: string;
  sub_type?: string;
  description?: string;
  sign_date?: string;
  counterparty?: string;
  contact_name?: string;
  contact_phone?: string;
  prepay_amount?: number;
  final_amount?: number;
  total_amount?: number;
  invoice_requirement?: string;
  end_date?: string;
  planned_end_date?: string;
  remind_date?: string;
  is_invoiced?: number;
  remit_type?: number;
  is_invoice_received?: number;
  is_electronic?: number;
  is_paper?: number;
  attachments?: string[];
  items?: ContractItemPayload[];
  remark?: string;
}

/** 合同状态变更请求参数(执行中/已终止手动切换) */
export interface ContractUpdateStatusPayload {
  /** 操作人用户 ID */
  user_id: string;
  contract_id: string;
  /** 目标状态:1-执行中,2-已终止 */
  contract_status: number;
}

/** 绑定/解绑发票请求参数(纯引用,收入绑销项/支出绑进项) */
export interface ContractBindInvoicePayload {
  /** 操作人用户 ID */
  user_id: string;
  contract_id: string;
  /** 发票 ID 数组 */
  invoice_ids: string[];
}
