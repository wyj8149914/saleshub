/**
 * 生产订单枚举
 *
 * 消费方:生产订单 Service/DTO、销售订单生产进度聚合;
 * 值与生产相关表 CHECK 约束一致;是否完成/添加待办/是否默认用通用 YesNo
 */

/** 生产订单状态:production_order.production_status */
export enum ProductionStatus {
    /** 待生产(尚无步骤完成) */
    Pending = 1,
    /** 生产中(步骤推进中) */
    InProduction = 2,
    /** 检验中 */
    Inspecting = 3,
    /** 包装中 */
    Packaging = 4,
    /** 待出库(包装完成) */
    AwaitShip = 5,
    /** 已出库 */
    Shipped = 6,
    /** 已取消 */
    Cancelled = 9,
}

/** ProductionStatus 合法值列表(@IsIn 校验用) */
export const PRODUCTION_STATUS_VALUES: number[] = [
    ProductionStatus.Pending,
    ProductionStatus.InProduction,
    ProductionStatus.Inspecting,
    ProductionStatus.Packaging,
    ProductionStatus.AwaitShip,
    ProductionStatus.Shipped,
    ProductionStatus.Cancelled,
];

/** 步骤类型:production_step.step_type / 步骤模板项 */
export enum StepType {
    /** 普通(如排单) */
    Normal = 1,
    /** 备料BOM(零件出库在订单包装完成后统一手动出库) */
    Bom = 2,
    /** 制备(自制/外包) */
    Make = 3,
}

/** StepType 合法值列表(@IsIn 校验用) */
export const STEP_TYPE_VALUES: number[] = [StepType.Normal, StepType.Bom, StepType.Make];

/** 制备方式:production_step.make_type(仅制备型步骤) */
export enum MakeType {
    /** 自制 */
    Self = 1,
    /** 外包 */
    Outsourced = 2,
}

/** MakeType 合法值列表(@IsIn 校验用) */
export const MAKE_TYPE_VALUES: number[] = [MakeType.Self, MakeType.Outsourced];

/** 检验判定:production_inspection.is_passed */
export enum InspectResult {
    /** 未判定 */
    Unjudged = 1,
    /** 合格 */
    Passed = 2,
    /** 不合格 */
    Failed = 3,
}

/** InspectResult 合法值列表(@IsIn 校验用) */
export const INSPECT_RESULT_VALUES: number[] = [
    InspectResult.Unjudged,
    InspectResult.Passed,
    InspectResult.Failed,
];

/** 生产阶段:production_order 检验/包装阶段设置(整阶段一份,检验项不单独设置) */
export enum ProductionPhase {
    /** 检验阶段 */
    Inspection = 1,
    /** 包装阶段 */
    Package = 2,
}

/** ProductionPhase 合法值列表(@IsIn 校验用) */
export const PRODUCTION_PHASE_VALUES: number[] = [
    ProductionPhase.Inspection,
    ProductionPhase.Package,
];
