// ============ 销售订单枚举 ============

/** 订单状态:1-未完成,2-已发货,3-已完成,4-已取消(终态) */
export enum OrderStatus {
  /** 未完成(创建后/生产发货中,尚未发货完成) */
  PENDING = 1,
  /** 已发货(生产订单出库并发货后置此状态) */
  DELIVERED = 2,
  /** 已完成 */
  COMPLETED = 3,
  /** 已取消(终态,不可变更) */
  CANCELLED = 4,
}

/** 收款状态:1-未收款,2-部分收款,3-已收款(由已收/订单金额推导) */
export enum PayStatus {
  /** 未收款 */
  UNPAID = 1,
  /** 部分收款 */
  PARTIAL = 2,
  /** 已收款 */
  PAID = 3,
}

/** 订单状态中文标签映射 */
export const ORDER_STATUS_LABELS: Record<number, string> = {
  [OrderStatus.PENDING]: '未完成',
  [OrderStatus.DELIVERED]: '已发货',
  [OrderStatus.COMPLETED]: '已完成',
  [OrderStatus.CANCELLED]: '已取消',
};

/** 收款状态中文标签映射 */
export const PAY_STATUS_LABELS: Record<number, string> = {
  [PayStatus.UNPAID]: '未收款',
  [PayStatus.PARTIAL]: '部分收款',
  [PayStatus.PAID]: '已收款',
};

// ============ 列表与详情 ============

/** 销售订单列表查询参数 */
export interface SalesOrderListQuery {
  pageIndex: number;
  pageSize: number;
  /** 订单状态,精确匹配(可选) */
  order_status?: number;
  /** 收款状态,精确匹配(可选) */
  pay_status?: number;
  /** 预交货日期起(含当天),YYYY-MM-DD(可选) */
  start_date?: string;
  /** 预交货日期止(含当天),YYYY-MM-DD(可选) */
  end_date?: string;
  /** 创建时间起(含当天),YYYY-MM-DD(可选,看板下钻按创建时间口径筛选,与预交货日期独立) */
  create_start_date?: string;
  /** 创建时间止(含当天),YYYY-MM-DD(可选,看板下钻按创建时间口径筛选,与预交货日期独立) */
  create_end_date?: string;
  /** 关键字,对订单编号/客户名称模糊匹配(可选) */
  keyword?: string;
}

/** 销售订单列表项(整单字段,不含合同文件预览地址) */
export interface SalesOrder {
  /** 销售订单主键 UUID(无连字符,32 位) */
  order_id: string;
  /** 订单编号,XS+8位日期+3位当日递增(如 XS20261204001) */
  order_no: string;
  /** 订单名称 */
  order_title: string;
  /** 创建人用户 ID */
  user_id: string;
  /** 客户档案 ID,存量订单可能为 null */
  customer_id: string | null;
  /** 客户名称(快照) */
  customer_name: string;
  /** 联系人(快照),存量订单可能为 null */
  contact_name: string | null;
  /** 联系方式(快照) */
  contact_phone: string;
  /** 联系地址(快照,选填) */
  contact_address: string | null;
  /** 订单金额,数字字符串(如 12800.00) */
  amount: string;
  /** 已收金额,数字字符串(如 5000.00) */
  received_amount: string;
  /** 收款状态:1-未收款,2-部分收款,3-已收款 */
  pay_status: number;
  /** 预交货日期,YYYY-MM-DD HH24:MI:SS 格式字符串 */
  delivery_date: string;
  /** 订单状态:1-未完成,2-已发货,3-已完成,4-已取消 */
  order_status: number;
  /** 备注,可能为 null */
  remark: string | null;
  /** 合同文件 ID(minio_file.relation_id),可能为 null */
  contract_file_id: string | null;
  /** 关联销项发票 ID,未关联时为 null */
  invoice_id: string | null;
  /** 关联销项发票号码(联查),未关联时为 null */
  invoice_number: string | null;
  /** 生产进度:该订单名下生产订单总数(不含取消,无生产订单为 0) */
  production_total: number;
  /** 生产进度:其中已出库数量 */
  production_shipped: number;
  /** 状态:1-正常 */
  status: number;
  /** 创建时间,YYYY-MM-DD HH24:MI:SS 格式字符串 */
  create_time: string;
}

/** 销售订单分页列表 datas */
export interface SalesOrderPageData {
  total: number;
  items: SalesOrder[];
}

/** 销售订单详情(含更新时间、合同文件预览地址与发货信息) */
export interface SalesOrderDetail extends SalesOrder {
  /** 更新时间,YYYY-MM-DD HH24:MI:SS 格式字符串 */
  update_time: string;
  /** 发货单号(未发货为 null) */
  shipment_no: string | null;
  /** 发货图片 relation_id 列表(未发货为 null) */
  shipment_images: string[] | null;
  /** 发货时间,YYYY-MM-DD HH24:MI:SS 格式字符串(未发货为 null) */
  shipment_time: string | null;
  /** 发货图片预览地址列表(与 shipment_images 顺序一致) */
  shipment_image_urls?: string[];
  /** 合同文件预览地址;未上传合同或原始文件缺失时无此字段 */
  contract_url?: string;
}

// ============ 新建/修改/收款/状态 ============

/** 新建销售订单请求参数 */
export interface SalesOrderCreatePayload {
  /** 创建人用户 ID */
  user_id: string;
  /** 订单名称,最长 100 字符 */
  order_title: string;
  /** 客户档案 ID,客户信息(名称/联系人/联系方式/联系地址)由服务端从档案带出快照 */
  customer_id: string;
  /** 订单金额,最多两位小数 */
  amount: number;
  /** 预交货日期,YYYY-MM-DD */
  delivery_date: string;
  /** 备注(可选,最长 500 字符) */
  remark?: string;
  /** 合同文件 ID(可选,/saleshub/file/upload 返回的 relation_id) */
  contract_file_id?: string;
}

/** 修改销售订单请求参数(order_no 与 user_id 不可改;仅更新传入字段) */
export interface SalesOrderUpdatePayload {
  order_id: string;
  order_title?: string;
  /** 客户档案 ID(可选,传入时服务端重新带出客户快照) */
  customer_id?: string;
  /** 修改后服务端按已收金额重新推导收款状态 */
  amount?: number;
  delivery_date?: string;
  remark?: string;
  contract_file_id?: string;
}

/** 销售订单收款请求参数 */
export interface SalesOrderReceivePayload {
  order_id: string;
  /** 本次收款金额,最多两位小数,必须大于 0,累加后不可超过订单金额 */
  received_amount: number;
}

/** 销售订单收款结果 datas */
export interface SalesOrderReceiveResult {
  /** 累加后的已收金额,数字字符串 */
  received_amount: string;
  /** 更新后的收款状态:1-未收款,2-部分收款,3-已收款 */
  pay_status: number;
}

/** 销售订单关联销项发票请求参数(发票与订单 1:1,仅销项发票;换绑自动释放旧发票) */
export interface SalesOrderBindInvoicePayload {
  /** 操作人用户 ID */
  user_id: string;
  /** 销售订单 ID */
  order_id: string;
  /** 销项发票 ID */
  invoice_id: string;
}
