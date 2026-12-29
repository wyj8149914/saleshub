import type { PaginatedData } from '@/types/inventory';

// ============ 枚举 ============

/** 周期模板生成周期:1-每周,2-每月,3-每季,4-每年 */
export enum RecurringCycleType {
  /** 每周(周一至周日,截止周日) */
  WEEKLY = 1,
  /** 每月(自然月,截止月末最后一天) */
  MONTHLY = 2,
  /** 每季(自然季,截止季末最后一天) */
  QUARTERLY = 3,
  /** 每年(自然年,截止12月31日) */
  YEARLY = 4,
}

/** 周期中文标签 */
export const RECURRING_CYCLE_LABELS: Record<number, string> = {
  [RecurringCycleType.WEEKLY]: '每周',
  [RecurringCycleType.MONTHLY]: '每月',
  [RecurringCycleType.QUARTERLY]: '每季',
  [RecurringCycleType.YEARLY]: '每年',
};

/** 周期标签颜色:周-蓝 月-绿 季-橙 年-紫 */
export const RECURRING_CYCLE_COLORS: Record<number, string> = {
  [RecurringCycleType.WEEKLY]: 'blue',
  [RecurringCycleType.MONTHLY]: 'green',
  [RecurringCycleType.QUARTERLY]: 'orange',
  [RecurringCycleType.YEARLY]: 'purple',
};

/** 模板启用状态:1-启用,2-停用(停用暂停生成可恢复,与软删除分离) */
export enum RecurringEnabled {
  ENABLED = 1,
  DISABLED = 2,
}

// ============ 请求类型 ============

/** 周期待办模板列表查询参数(仅管理员) */
export interface RecurringListQuery {
  /** 页码,从 1 开始 */
  pageIndex: number;
  /** 每页数量 */
  pageSize: number;
  /** 操作人用户 ID(管理员校验用) */
  user_id: string;
  /** 生成周期 */
  cycle_type?: number;
  /** 待办类型 ID */
  type_id?: string;
  /** 是否启用:1-启用,2-停用 */
  is_enabled?: number;
  /** 关键字,对事项名称模糊匹配 */
  keyword?: string;
}

/** 新建周期模板参数(创建成功后立即生成当前周期首条实例) */
export interface RecurringCreatePayload {
  /** 事项名称,最长 100 字符 */
  title: string;
  /** 待办类型 ID(必填) */
  type_id: string;
  /** 生成周期:1-每周,2-每月,3-每季,4-每年 */
  cycle_type: number;
  /** 重要程度(可选,默认 4-不重要不紧急) */
  priority?: number;
  /** 执行人用户 ID 列表(至少 1 个,最多 20 个) */
  executor_ids: string[];
  /** 备注(可选,最长 500 字符) */
  remark?: string;
  /** 操作人用户 ID(管理员) */
  user_id: string;
}

/** 修改周期模板参数(变更从下个周期生效;cycle_type 修改时下次生成日期按新周期重算) */
export interface RecurringUpdatePayload {
  /** 周期模板 ID */
  recurring_id: string;
  /** 事项名称 */
  title?: string;
  /** 待办类型 ID */
  type_id?: string;
  /** 生成周期 */
  cycle_type?: number;
  /** 重要程度 */
  priority?: number;
  /** 执行人用户 ID 列表(传入时整体替换) */
  executor_ids?: string[];
  /** 备注 */
  remark?: string;
  /** 操作人用户 ID(管理员) */
  user_id: string;
}

/** 周期模板启用状态变更参数 */
export interface RecurringSetEnabledPayload {
  /** 操作人用户 ID(管理员) */
  user_id: string;
  /** 周期模板 ID */
  recurring_id: string;
  /** 是否启用:1-启用,2-停用 */
  is_enabled: number;
}

/** 模板 ID + 操作人参数(详情/删除) */
export interface RecurringIdPayload {
  /** 操作人用户 ID(管理员) */
  user_id: string;
  /** 周期模板 ID */
  recurring_id: string;
}

// ============ 响应类型 ============

/** 模板执行人(接口仅返回 user_id,姓名由前端用户列表映射) */
export interface RecurringExecutor {
  user_id: string;
}

/** 周期待办模板列表行 */
export interface RecurringTodo {
  /** 周期模板主键 UUID(无连字符,32 位) */
  recurring_id: string;
  /** 事项名称 */
  title: string;
  /** 待办类型 ID */
  type_id: string;
  /** 待办类型名称(按 type_id 联查),可为 null */
  type_name: string | null;
  /** 生成周期:1-每周,2-每月,3-每季,4-每年 */
  cycle_type: number;
  /** 重要程度:1-重要紧急,2-重要不紧急,3-不重要紧急,4-不重要不紧急 */
  priority: number;
  /** 下次生成日期,YYYY-MM-DD(今天>=该日期时扫描生成) */
  next_generate_date: string;
  /** 是否启用:1-启用,2-停用 */
  is_enabled: number;
  /** 备注,可为 null */
  remark: string | null;
  /** 创建人用户 ID(生成的实例创建人同此) */
  user_id: string;
  /** 执行人列表 */
  executors: RecurringExecutor[];
  /** 创建时间,YYYY-MM-DD HH24:MI:SS */
  create_time: string;
}

/** 周期待办模板分页列表 datas */
export type RecurringPageData = PaginatedData<RecurringTodo>;

/** 模板已生成的待办实例条目(详情内展示) */
export interface RecurringInstance {
  /** 待办事项 ID */
  todo_id: string;
  /** 实例标题(周期标识+事项名称) */
  title: string;
  /** 截止日期,YYYY-MM-DD */
  deadline: string;
  /** 是否完成:1-否,2-是 */
  is_completed: number;
  /** 完成时间,未完成为 null */
  completed_time: string | null;
  /** 生成时间,YYYY-MM-DD HH24:MI:SS */
  create_time: string;
}

/** 周期待办模板详情 */
export interface RecurringTodoDetail extends Omit<RecurringTodo, 'type_name'> {
  /** 待办类型名称,可为 null */
  type_name: string | null;
  /** 更新时间,YYYY-MM-DD HH24:MI:SS */
  update_time: string;
  /** 状态:1-正常,2-删除 */
  status: number;
  /** 已生成实例总数 */
  instance_total: number;
  /** 已生成实例列表(最近 50 条,按截止日期倒序) */
  instances: RecurringInstance[];
}
