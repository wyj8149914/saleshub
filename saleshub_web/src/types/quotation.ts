// ============ 报价单/客户档案 枚举与标签 ============

/** 客户档案状态:1-正常,2-停用 */
export enum CustomerStatus {
  /** 正常 */
  NORMAL = 1,
  /** 停用 */
  DISABLED = 2,
}

/** 客户状态中文标签映射 */
export const CUSTOMER_STATUS_LABELS: Record<number, string> = {
  [CustomerStatus.NORMAL]: '正常',
  [CustomerStatus.DISABLED]: '已停用',
};

/** 报价单业务状态:1-已报价,2-成交(自动生成销售订单),3-未成交 */
export enum QuoteBizStatus {
  /** 已报价(创建即此状态) */
  QUOTED = 1,
  /** 成交 */
  SUCCESS = 2,
  /** 未成交 */
  FAILED = 3,
}

/** 报价单业务状态中文标签映射 */
export const QUOTE_BIZ_STATUS_LABELS: Record<number, string> = {
  [QuoteBizStatus.QUOTED]: '已报价',
  [QuoteBizStatus.SUCCESS]: '成交',
  [QuoteBizStatus.FAILED]: '未成交',
};

/** 报价单业务状态标签颜色映射 */
export const QUOTE_BIZ_STATUS_COLORS: Record<number, string> = {
  [QuoteBizStatus.QUOTED]: 'blue',
  [QuoteBizStatus.SUCCESS]: 'success',
  [QuoteBizStatus.FAILED]: 'error',
};

// ============ 客户档案 ============

/** 客户档案列表项 */
export interface Customer {
  /** 客户档案主键 UUID(无连字符,32 位) */
  customer_id: string;
  /** 客户名称 */
  customer_name: string;
  /** 联系人 */
  contact_name: string;
  /** 联系方式 */
  contact_phone: string;
  /** 客户地址,可能为 null */
  address: string | null;
  /** 备注,可能为 null */
  remark: string | null;
  /** 状态:1-正常,2-停用 */
  status: number;
  /** 创建时间,YYYY-MM-DD HH24:MI:SS 格式字符串 */
  create_time: string;
}

/** 客户档案分页列表 datas */
export interface CustomerPageData {
  total: number;
  items: Customer[];
}

/** 客户档案列表查询参数 */
export interface CustomerListQuery {
  pageIndex: number;
  pageSize: number;
  /** 状态筛选:1-正常(默认),2-停用(配合显示已停用开关) */
  status?: number;
  /** 关键字,对客户名称/联系方式模糊匹配(可选) */
  keyword?: string;
}

/** 新建客户档案请求参数 */
export interface CustomerCreatePayload {
  /** 客户名称,最长 100 字符 */
  customer_name: string;
  /** 联系人,最长 50 字符 */
  contact_name: string;
  /** 联系方式,最长 20 字符 */
  contact_phone: string;
  /** 客户地址(可选,最长 255 字符) */
  address?: string;
  /** 备注(可选,最长 500 字符) */
  remark?: string;
}

/** 修改客户档案请求参数(仅更新传入字段) */
export interface CustomerUpdatePayload {
  customer_id: string;
  customer_name?: string;
  contact_name?: string;
  contact_phone?: string;
  address?: string;
  remark?: string;
}

/** 客户档案停用/启用请求参数 */
export interface CustomerUpdateStatusPayload {
  customer_id: string;
  /** 目标状态:1-正常,2-停用 */
  status: number;
}

// ============ 报价单 ============

/** 报价明细行(服务端返回,行金额由服务端计算落库) */
export interface QuoteItem {
  /** 明细行主键 UUID(无连字符,32 位) */
  item_id: string;
  /** 所属报价单 ID */
  quote_id: string;
  /** 排序号,从 0 开始 */
  sort_order: number;
  /** 产品名称 */
  product_name: string;
  /** 详情规格1,可能为 null */
  spec1: string | null;
  /** 详情规格2,可能为 null */
  spec2: string | null;
  /** 单位,可能为 null */
  unit: string | null;
  /** 数量 */
  quantity: number;
  /** 单价,数字字符串 */
  price: string;
  /** 行金额(数量×单价),数字字符串 */
  amount: string;
  /** 行备注,可能为 null */
  remark: string | null;
}

/** 报价单列表项 */
export interface QuoteListItem {
  /** 报价单主键 UUID(无连字符,32 位) */
  quote_id: string;
  /** 报价单编号,BJ+8位日期+3位当日序号(如 BJ20261204001) */
  quote_no: string;
  /** 客户名称(快照) */
  customer_name: string;
  /** 联系人(快照) */
  contact_name: string;
  /** 联系方式(快照) */
  contact_phone: string;
  /** 报价日期,YYYY-MM-DD */
  quote_date: string;
  /** 报价有效期天数 */
  valid_days: number;
  /** 报价总金额,数字字符串 */
  total_amount: string;
  /** 业务状态:1-已报价,2-成交,3-未成交 */
  biz_status: number;
  /** 创建时间,YYYY-MM-DD HH24:MI:SS 格式字符串 */
  create_time: string;
}

/** 报价单详情(含快照地址/说明类字段与明细行) */
export interface QuoteDetail extends QuoteListItem {
  /** 创建人用户 ID */
  user_id: string;
  /** 客户档案 ID */
  customer_id: string;
  /** 客户地址(快照),可能为 null */
  customer_address: string | null;
  /** 相关说明(货期),可能为 null */
  delivery_note: string | null;
  /** 相关开票说明,可能为 null */
  invoice_note: string | null;
  /** 更新时间,YYYY-MM-DD HH24:MI:SS 格式字符串 */
  update_time: string;
  /** 明细行(按排序号升序) */
  items: QuoteItem[];
}

/** 报价单分页列表 datas */
export interface QuotePageData {
  total: number;
  items: QuoteListItem[];
}

/** 报价单列表查询参数 */
export interface QuoteListQuery {
  pageIndex: number;
  pageSize: number;
  /** 业务状态筛选:1-已报价,2-成交,3-未成交(可选) */
  biz_status?: number;
  /** 关键字,对报价单编号/客户名称模糊匹配(可选) */
  keyword?: string;
}

/** 报价明细行提交参数(行金额服务端计算,不传) */
export interface QuoteItemPayload {
  /** 产品名称,最长 100 字符 */
  product_name: string;
  /** 详情规格1(可选,最长 200 字符) */
  spec1?: string;
  /** 详情规格2(可选,最长 200 字符) */
  spec2?: string;
  /** 单位(可选,最长 20 字符) */
  unit?: string;
  /** 数量,正整数 */
  quantity: number;
  /** 单价,最多两位小数,不小于 0 */
  price: number;
  /** 行备注(可选,最长 500 字符) */
  remark?: string;
}

/** 新建报价单请求参数 */
export interface QuoteCreatePayload {
  /** 创建人用户 ID */
  user_id: string;
  /** 客户档案 ID(联系人/电话/地址由服务端带出快照) */
  customer_id: string;
  /** 报价日期,YYYY-MM-DD */
  quote_date: string;
  /** 相关说明/货期(可选,最长 500 字符) */
  delivery_note?: string;
  /** 相关开票说明(可选,最长 500 字符) */
  invoice_note?: string;
  /** 报价有效期天数(可选,默认 15) */
  valid_days?: number;
  /** 报价明细行,至少一行 */
  items: QuoteItemPayload[];
}

/** 修改报价单请求参数(仅更新传入字段;已成交报价单仅允许说明类字段) */
export interface QuoteUpdatePayload {
  /** 操作人用户 ID */
  user_id: string;
  quote_id: string;
  /** 客户档案 ID(可选;传入时重新带出快照) */
  customer_id?: string;
  /** 报价日期,YYYY-MM-DD(可选) */
  quote_date?: string;
  delivery_note?: string;
  invoice_note?: string;
  valid_days?: number;
  /** 报价明细行(可选;传入时整单替换) */
  items?: QuoteItemPayload[];
}

/** 报价单业务状态变更请求参数(标记成交时服务端自动生成销售订单) */
export interface QuoteUpdateStatusPayload {
  /** 操作人用户 ID(成交生成订单时记录为订单创建人) */
  user_id: string;
  quote_id: string;
  /** 目标业务状态:1-已报价,2-成交,3-未成交 */
  biz_status: number;
  /** 生成订单的订单名称(可选,仅成交时生效) */
  order_title?: string;
}

/** 报价单状态变更结果 datas(仅成交时返回订单信息) */
export interface QuoteStatusResult {
  order_id?: string;
  order_no?: string;
  /** true=本次新生成订单,false=关联既有订单 */
  order_created?: boolean;
}

/** 新建报价单结果 datas */
export interface QuoteCreateResult {
  quote_id: string;
  quote_no: string;
  total_amount: string;
}

/** 报价单 PDF 预览/下载结果 datas */
export interface QuotePdfResult {
  /** PDF 预览地址(MinIO 公开 URL) */
  url: string;
  /** 文件名(编号_客户名称.pdf) */
  file_name: string;
}
