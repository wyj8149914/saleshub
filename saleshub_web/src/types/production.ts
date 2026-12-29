// ============ 生产订单枚举 ============

/** 生产订单状态:1-待生产,2-生产中,3-检验中,4-包装中,5-待出库,6-已出库,9-已取消 */
export enum ProductionStatus {
  /** 待生产(尚无步骤完成) */
  PENDING = 1,
  /** 生产中(步骤推进中) */
  IN_PRODUCTION = 2,
  /** 检验中 */
  INSPECTING = 3,
  /** 包装中 */
  PACKAGING = 4,
  /** 待出库(包装完成) */
  AWAIT_SHIP = 5,
  /** 已出库 */
  SHIPPED = 6,
  /** 已取消 */
  CANCELLED = 9,
}

/** 生产订单状态中文标签映射 */
export const PRODUCTION_STATUS_LABELS: Record<number, string> = {
  [ProductionStatus.PENDING]: '待生产',
  [ProductionStatus.IN_PRODUCTION]: '生产中',
  [ProductionStatus.INSPECTING]: '检验中',
  [ProductionStatus.PACKAGING]: '包装中',
  [ProductionStatus.AWAIT_SHIP]: '待出库',
  [ProductionStatus.SHIPPED]: '已出库',
  [ProductionStatus.CANCELLED]: '已取消',
};

/** 生产订单状态标签颜色映射 */
export const PRODUCTION_STATUS_COLORS: Record<number, string> = {
  [ProductionStatus.PENDING]: 'default',
  [ProductionStatus.IN_PRODUCTION]: 'blue',
  [ProductionStatus.INSPECTING]: 'purple',
  [ProductionStatus.PACKAGING]: 'orange',
  [ProductionStatus.AWAIT_SHIP]: 'cyan',
  [ProductionStatus.SHIPPED]: 'success',
  [ProductionStatus.CANCELLED]: 'error',
};

/** 步骤类型:1-普通,2-备料BOM,3-制备 */
export enum StepType {
  /** 普通(如排单) */
  NORMAL = 1,
  /** 备料BOM(零件出库在订单包装完成后统一手动出库) */
  BOM = 2,
  /** 制备(自制/外包) */
  MAKE = 3,
}

/** 步骤类型中文标签映射 */
export const STEP_TYPE_LABELS: Record<number, string> = {
  [StepType.NORMAL]: '普通',
  [StepType.BOM]: '备料BOM',
  [StepType.MAKE]: '制备',
};

/** 制备方式:1-自制,2-外包 */
export enum MakeType {
  SELF = 1,
  OUTSOURCED = 2,
}

/** 制备方式中文标签映射 */
export const MAKE_TYPE_LABELS: Record<number, string> = {
  [MakeType.SELF]: '自制',
  [MakeType.OUTSOURCED]: '外包',
};

/** 检验判定:1-未判定,2-合格,3-不合格 */
export enum InspectResult {
  UNJUDGED = 1,
  PASSED = 2,
  FAILED = 3,
}

/** 检验判定中文标签映射 */
export const INSPECT_RESULT_LABELS: Record<number, string> = {
  [InspectResult.UNJUDGED]: '未判定',
  [InspectResult.PASSED]: '合格',
  [InspectResult.FAILED]: '不合格',
};

/** 生产阶段:1-检验,2-包装(阶段设置用,整阶段一份,检验项不单独设置) */
export enum ProductionPhase {
  /** 检验阶段 */
  INSPECTION = 1,
  /** 包装阶段 */
  PACKAGE = 2,
}

// ============ 生产订单 ============

/** 生产订单列表项 */
export interface ProductionOrder {
  /** 生产订单主键 UUID(无连字符,32 位) */
  production_id: string;
  /** 生产订单编号,SC+8位日期+3位当日递增 */
  production_no: string;
  /** 关联销售订单 ID */
  sales_order_id: string;
  /** 关联销售订单编号(快照) */
  sales_order_no: string;
  /** 生产订单状态 */
  production_status: ProductionStatus;
  /** 产品行汇总文案(如:产品A×2、产品B×1) */
  products: string;
  /** 备注 */
  remark: string | null;
  /** 创建人用户 ID */
  user_id: string;
  /** 创建时间,YYYY-MM-DD HH:mm:ss */
  create_time: string;
}

/** 生产订单分页列表 datas */
export interface ProductionPageData {
  total: number;
  items: ProductionOrder[];
}

/** 生产订单产品行 */
export interface ProductionItem {
  item_id: string;
  product_id: string;
  product_name: string;
  /** 生产数量(台数) */
  quantity: number;
}

/** 生产步骤 */
export interface ProductionStep {
  step_id: string;
  step_name: string;
  step_type: StepType;
  /** 排序号,从0开始,完成顺序按此串行 */
  sort_order: number;
  /** 截止日期 YYYY-MM-DD,未填为 null */
  deadline: string | null;
  owner_user_id: string | null;
  owner_name: string | null;
  /** 是否添加待办:1-否,2-是 */
  add_todo: number;
  /** 关联待办 ID,自动生成 */
  todo_id: string | null;
  /** 待办备注(add_todo=2生成待办时写入待办备注,选填) */
  todo_remark: string | null;
  /** 是否完成:1-否,2-是 */
  is_completed: number;
  completed_time: string | null;
  /** 制备方式(仅制备型步骤) */
  make_type: MakeType | null;
  supplier_note: string | null;
}

/** 备料补充零件/包装材料通用行(含零件名称/规格文案) */
export interface MaterialRow {
  material_id: string;
  item_id: string;
  spec_id: string;
  quantity: number;
  item_name?: string;
  spec?: string;
  unit?: string | null;
}

/** 备料补充零件(带所属步骤) */
export interface StepMaterialRow extends MaterialRow {
  step_id: string;
}

/** BOM 展开清单行(按产品行展开,数量=单台×生产数量) */
export interface BomRow {
  product_name: string;
  item_id: string;
  spec_id: string;
  item_name: string;
  item_code: string;
  spec: string;
  unit: string | null;
  quantity_per_product: number;
  quantity_total: number;
}

/** 检验项 */
export interface InspectionRow {
  inspection_id: string;
  item_name: string;
  /** 判定基准 */
  criteria: string | null;
  /** 是否合格:1-未判定,2-合格,3-不合格 */
  is_passed: InspectResult;
  remark: string | null;
  sort_order: number;
}

/** 检验/包装阶段设置(整阶段一份,挂在生产订单上,检验项不单独设置) */
export interface PhaseSetting {
  /** 截止日期 YYYY-MM-DD,未填为 null */
  deadline: string | null;
  owner_user_id: string | null;
  owner_name: string | null;
  /** 是否添加待办:1-否,2-是(负责人+截止日期齐全后自动生成待办,阶段完成自动完结) */
  add_todo: number;
  /** 待办备注(生成待办时写入待办备注,选填) */
  todo_remark: string | null;
  /** 关联待办 ID,自动生成 */
  todo_id: string | null;
}

/** 生产订单详情 */
export interface ProductionDetail extends ProductionOrder {
  update_time: string;
  inspection_completed_time: string | null;
  package_completed_time: string | null;
  template_id: string | null;
  items: ProductionItem[];
  steps: ProductionStep[];
  /** 备料补充零件(按 step_id 关联步骤) */
  step_materials: StepMaterialRow[];
  /** BOM 展开清单(供备料查漏) */
  bom_items: BomRow[];
  /** 检验阶段设置(整阶段一份) */
  inspection_setting: PhaseSetting;
  inspections: InspectionRow[];
  /** 包装阶段设置(整阶段一份) */
  package_setting: PhaseSetting;
  package_materials: MaterialRow[];
}

// ============ 模板 ============

/** 生产步骤模板项 */
export interface StepTemplateItem {
  relation_id: string;
  step_name: string;
  step_type: StepType;
  sort_order: number;
}

/** 生产步骤模板 */
export interface StepTemplate {
  template_id: string;
  template_name: string;
  /** 是否默认模板:1-否,2-是 */
  is_default: number;
  remark: string | null;
  status: number;
  create_time: string;
  steps: StepTemplateItem[];
}

/** 检验模板项 */
export interface InspectionTemplateItem {
  relation_id: string;
  item_name: string;
  criteria: string | null;
  sort_order: number;
}

/** 检验模板 */
export interface InspectionTemplate {
  template_id: string;
  template_name: string;
  is_default: number;
  remark: string | null;
  status: number;
  create_time: string;
  items: InspectionTemplateItem[];
}

// ============ 请求参数 ============

/** 生产订单列表查询参数 */
export interface ProductionListQuery {
  pageIndex: number;
  pageSize: number;
  /** 生产订单状态,单值筛选(可选) */
  production_status?: number;
  /** 生产订单状态列表,逗号分隔(可选,如 "4,5") */
  production_status_list?: string;
  /** 关联销售订单 ID(可选) */
  sales_order_id?: string;
  /** 关键字:生产单号/销售单号/产品名模糊(可选) */
  keyword?: string;
}

/** 创建生产订单产品行 */
export interface ProductionCreateItem {
  product_id: string;
  quantity: number;
}

/** 创建生产订单参数 */
export interface ProductionCreatePayload {
  user_id: string;
  sales_order_id: string;
  /** 步骤模板 ID(可选,不传用默认模板) */
  template_id?: string;
  /** 检验模板 ID(可选,不传用默认模板) */
  inspection_template_id?: string;
  items: ProductionCreateItem[];
  remark?: string;
}

/** 修改生产步骤参数(仅更新传入字段) */
export interface StepUpdatePayload {
  user_id: string;
  step_id: string;
  step_name?: string;
  deadline?: string;
  owner_user_id?: string;
  /** 是否添加待办:1-否,2-是 */
  add_todo?: number;
  /** 待办备注(add_todo=2时写入生成的待办备注,传空串表示清空) */
  todo_remark?: string;
  make_type?: MakeType;
  supplier_note?: string;
}

/** 新增生产步骤参数 */
export interface StepAddPayload {
  user_id: string;
  production_id: string;
  step_name: string;
  step_type: StepType;
  deadline?: string;
  owner_user_id?: string;
  add_todo?: number;
  make_type?: MakeType;
  supplier_note?: string;
}

/** 新增材料行参数(备料补充零件用 step_id,包装材料用 production_id) */
export interface MaterialAddPayload {
  user_id: string;
  /** 备料步骤 ID(备料补充零件) */
  step_id?: string;
  /** 生产订单 ID(包装材料) */
  production_id?: string;
  item_id: string;
  spec_id: string;
  quantity: number;
}

/** 新增检验项参数 */
export interface InspectionAddPayload {
  user_id: string;
  production_id: string;
  item_name: string;
  criteria?: string;
}

/** 修改检验项参数 */
export interface InspectionUpdatePayload {
  user_id: string;
  inspection_id: string;
  item_name?: string;
  criteria?: string;
  is_passed?: InspectResult;
  remark?: string;
}

/** 完成包装参数 */
export interface PackageCompletePayload {
  user_id: string;
  production_id: string;
}

/** 检验/包装阶段设置参数(仅 admin;仅更新传入字段,空字符串表示清空) */
export interface PhaseUpdatePayload {
  user_id: string;
  production_id: string;
  /** 目标阶段:1-检验,2-包装 */
  phase: ProductionPhase;
  deadline?: string;
  owner_user_id?: string;
  add_todo?: number;
  todo_remark?: string;
}

/** 生产订单保存/编辑模板项 */
export interface StepTemplateItemPayload {
  step_name: string;
  step_type: StepType;
}

/** 生产步骤模板保存参数(创建与更新共用,更新时 steps 可选) */
export interface StepTemplateSavePayload {
  user_id: string;
  template_name: string;
  is_default?: number;
  remark?: string;
  steps: StepTemplateItemPayload[];
}

/** 检验模板保存项 */
export interface InspectionTemplateItemPayload {
  item_name: string;
  criteria?: string;
}

/** 检验模板保存参数(创建与更新共用,更新时 items 可选) */
export interface InspectionTemplateSavePayload {
  user_id: string;
  template_name: string;
  is_default?: number;
  remark?: string;
  items: InspectionTemplateItemPayload[];
}

/** 编辑生产订单参数(仅 admin;仅待生产状态;产品行整体替换) */
export interface ProductionUpdatePayload {
  user_id: string;
  production_id: string;
  items: { product_id: string; quantity: number }[];
  /** 备注(可选;传空字符串表示清空备注) */
  remark?: string;
}

/** 生产订单出库明细项(零件+规格+仓库,仓库为空表示未分配库存) */
export interface ProductionStockOutItem {
  item_id: string;
  spec_id: string;
  quantity: number;
  warehouse_id?: string;
}

/** 生产订单出库参数(仅 admin;仅待出库状态) */
export interface ProductionStockOutPayload {
  user_id: string;
  production_id: string;
  /** 出库日期,YYYY-MM-DD(可选,默认当天) */
  date?: string;
  items: ProductionStockOutItem[];
}

/** 销售订单发货参数 */
export interface ShipPayload {
  user_id: string;
  order_id: string;
  /** 发货单号(手填快递/物流单号) */
  shipment_no: string;
  /** 发货图片 relation_id 列表(1~9张) */
  shipment_images: string[];
}
