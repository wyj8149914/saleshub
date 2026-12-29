import { Type } from 'class-transformer';
import {
    ArrayMaxSize,
    ArrayMinSize,
    IsArray,
    IsIn,
    IsInt,
    IsNotEmpty,
    IsOptional,
    IsString,
    Matches,
    MaxLength,
    Min,
    ValidateNested,
} from 'class-validator';
import { PageDto } from './base.dto';
import { StockOutItemEntryDto } from './stock.dto';
import {
    INSPECT_RESULT_VALUES,
    MAKE_TYPE_VALUES,
    PRODUCTION_PHASE_VALUES,
    PRODUCTION_STATUS_VALUES,
    STEP_TYPE_VALUES,
} from '../interfaces/production.enum';
import { YES_NO_VALUES } from '../interfaces/common.enum';

/**
 * 生产订单模块请求DTO
 *
 * 状态枚举:
 * - 生产订单状态:1-待生产,2-生产中,3-检验中,4-包装中,5-待出库,6-已出库,9-已取消
 * - 步骤类型:1-普通,2-备料BOM,3-制备
 * - 制备方式:1-自制,2-外包
 * - 是否类标记(添加待办/是否完成/是否合格)沿用 1-否/未判定,2-是/合格,3-不合格
 */

// ============ 步骤模板 ============

/**
 * 模板步骤项(新建/编辑模板时整体提交)
 */
export class StepTemplateItemDto {
    /** 步骤名称 */
    @IsString()
    @IsNotEmpty({ message: '步骤名称不能为空' })
    @MaxLength(50, { message: '步骤名称长度不能超过50' })
    step_name: string;

    /** 步骤类型:1-普通,2-备料BOM,3-制备 */
    @Type(() => Number)
    @IsInt()
    @IsIn(STEP_TYPE_VALUES, { message: '步骤类型只能为1-普通,2-备料BOM,3-制备' })
    step_type: number;
}

/**
 * 新建生产步骤模板DTO(POST /production/template/create)
 */
export class CreateStepTemplateDto {
    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 模板名称 */
    @IsString()
    @IsNotEmpty({ message: '模板名称不能为空' })
    @MaxLength(50, { message: '模板名称长度不能超过50' })
    template_name: string;

    /** 是否默认模板:1-否,2-是(设为默认时其余模板自动取消默认) */
    @Type(() => Number)
    @IsInt()
    @IsIn(YES_NO_VALUES, { message: '是否默认只能为1-否,2-是' })
    @IsOptional()
    is_default?: number;

    /** 备注(可选) */
    @IsString()
    @MaxLength(500, { message: '备注长度不能超过500' })
    @IsOptional()
    remark?: string;

    /** 步骤列表(按提交顺序落 sort_order,至少1步) */
    @IsArray({ message: '步骤列表必须是数组' })
    @ArrayMinSize(1, { message: '模板至少需要一个步骤' })
    @ValidateNested({ each: true })
    @Type(() => StepTemplateItemDto)
    steps: StepTemplateItemDto[];
}

/**
 * 修改生产步骤模板DTO(POST /production/template/update)
 *
 * 步骤列表整体替换(旧行软删并写入新行);steps 不传则仅更新模板基本信息
 */
export class UpdateStepTemplateDto {
    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 模板ID */
    @IsString()
    @IsNotEmpty({ message: '模板ID不能为空' })
    template_id: string;

    /** 模板名称(可选) */
    @IsString()
    @MaxLength(50, { message: '模板名称长度不能超过50' })
    @IsOptional()
    template_name?: string;

    /** 是否默认模板:1-否,2-是(可选) */
    @Type(() => Number)
    @IsInt()
    @IsIn(YES_NO_VALUES, { message: '是否默认只能为1-否,2-是' })
    @IsOptional()
    is_default?: number;

    /** 备注(可选) */
    @IsString()
    @MaxLength(500, { message: '备注长度不能超过500' })
    @IsOptional()
    remark?: string;

    /** 步骤列表(可选,传入时整体替换) */
    @IsArray({ message: '步骤列表必须是数组' })
    @ArrayMinSize(1, { message: '模板至少需要一个步骤' })
    @ValidateNested({ each: true })
    @Type(() => StepTemplateItemDto)
    @IsOptional()
    steps?: StepTemplateItemDto[];
}

/**
 * 模板ID DTO(POST /production/template/delete)
 */
export class TemplateIdDto {
    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 模板ID */
    @IsString()
    @IsNotEmpty({ message: '模板ID不能为空' })
    template_id: string;
}

// ============ 检验模板 ============

/**
 * 检验模板项(新建/编辑模板时整体提交)
 */
export class InspectionTemplateItemDto {
    /** 检验项名称 */
    @IsString()
    @IsNotEmpty({ message: '检验项名称不能为空' })
    @MaxLength(100, { message: '检验项名称长度不能超过100' })
    item_name: string;

    /** 默认判定基准(可选) */
    @IsString()
    @MaxLength(500, { message: '判定基准长度不能超过500' })
    @IsOptional()
    criteria?: string;
}

/**
 * 新建检验模板DTO(POST /production/inspectionTemplate/create)
 */
export class CreateInspectionTemplateDto {
    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 模板名称 */
    @IsString()
    @IsNotEmpty({ message: '模板名称不能为空' })
    @MaxLength(50, { message: '模板名称长度不能超过50' })
    template_name: string;

    /** 是否默认模板:1-否,2-是(可选) */
    @Type(() => Number)
    @IsInt()
    @IsIn(YES_NO_VALUES, { message: '是否默认只能为1-否,2-是' })
    @IsOptional()
    is_default?: number;

    /** 备注(可选) */
    @IsString()
    @MaxLength(500, { message: '备注长度不能超过500' })
    @IsOptional()
    remark?: string;

    /** 检验项列表(按提交顺序落 sort_order,至少1项) */
    @IsArray({ message: '检验项列表必须是数组' })
    @ArrayMinSize(1, { message: '模板至少需要一个检验项' })
    @ValidateNested({ each: true })
    @Type(() => InspectionTemplateItemDto)
    items: InspectionTemplateItemDto[];
}

/**
 * 修改检验模板DTO(POST /production/inspectionTemplate/update)
 */
export class UpdateInspectionTemplateDto {
    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 模板ID */
    @IsString()
    @IsNotEmpty({ message: '模板ID不能为空' })
    template_id: string;

    /** 模板名称(可选) */
    @IsString()
    @MaxLength(50, { message: '模板名称长度不能超过50' })
    @IsOptional()
    template_name?: string;

    /** 是否默认模板:1-否,2-是(可选) */
    @Type(() => Number)
    @IsInt()
    @IsIn(YES_NO_VALUES, { message: '是否默认只能为1-否,2-是' })
    @IsOptional()
    is_default?: number;

    /** 备注(可选) */
    @IsString()
    @MaxLength(500, { message: '备注长度不能超过500' })
    @IsOptional()
    remark?: string;

    /** 检验项列表(可选,传入时整体替换) */
    @IsArray({ message: '检验项列表必须是数组' })
    @ArrayMinSize(1, { message: '模板至少需要一个检验项' })
    @ValidateNested({ each: true })
    @Type(() => InspectionTemplateItemDto)
    @IsOptional()
    items?: InspectionTemplateItemDto[];
}

// ============ 生产订单 ============

/**
 * 生产订单产品行(创建生产订单时勾选)
 */
export class ProductionItemEntryDto {
    /** 产品ID */
    @IsString()
    @IsNotEmpty({ message: '产品ID不能为空' })
    product_id: string;

    /** 生产数量(台数),不小于1 */
    @Type(() => Number)
    @IsInt({ message: '生产数量必须是整数' })
    @Min(1, { message: '生产数量不能小于1' })
    quantity: number;
}

/**
 * 创建生产订单DTO(POST /production/create)
 *
 * 必须关联销售订单;一单可含多个产品行,同一产品不可重复出现在本单及
 * 该订单下其它未取消的生产订单中;生产步骤与检验项分别由所选模板生成
 */
export class CreateProductionDto {
    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 关联销售订单ID */
    @IsString()
    @IsNotEmpty({ message: '销售订单ID不能为空' })
    sales_order_id: string;

    /** 步骤模板ID(可选,不传用默认模板) */
    @IsString()
    @MaxLength(32, { message: '模板ID长度不能超过32' })
    @IsOptional()
    template_id?: string;

    /** 检验模板ID(可选,不传用默认模板) */
    @IsString()
    @MaxLength(32, { message: '检验模板ID长度不能超过32' })
    @IsOptional()
    inspection_template_id?: string;

    /** 产品行列表(至少1行,同一产品不可重复) */
    @IsArray({ message: '产品行列表必须是数组' })
    @ArrayMinSize(1, { message: '至少选择一个产品' })
    @ValidateNested({ each: true })
    @Type(() => ProductionItemEntryDto)
    items: ProductionItemEntryDto[];

    /** 备注(可选) */
    @IsString()
    @MaxLength(500, { message: '备注长度不能超过500' })
    @IsOptional()
    remark?: string;
}

/**
 * 编辑生产订单DTO(POST /production/update)
 *
 * 仅 admin 可操作;仅 1-待生产 状态可编辑
 * 关联销售订单与步骤/检验模板创建后不可变更;产品行整体替换,备注可选更新
 */
export class UpdateProductionDto {
    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 生产订单ID */
    @IsString()
    @IsNotEmpty({ message: '生产订单ID不能为空' })
    production_id: string;

    /** 产品行列表(整体替换,至少1行,同一产品不可重复) */
    @IsArray({ message: '产品行列表必须是数组' })
    @ArrayMinSize(1, { message: '至少选择一个产品' })
    @ValidateNested({ each: true })
    @Type(() => ProductionItemEntryDto)
    items: ProductionItemEntryDto[];

    /** 备注(可选;传空字符串表示清空备注,不传表示不修改) */
    @IsString()
    @MaxLength(500, { message: '备注长度不能超过500' })
    @IsOptional()
    remark?: string;
}

/**
 * 生产订单列表查询DTO(GET /production/list)
 *
 * 检验/包装页复用:production_status_list 传逗号分隔状态(如 4,5)
 */
export class ListProductionDto extends PageDto {
    /** 生产订单状态(可选,单值筛选) */
    @Type(() => Number)
    @IsInt()
    @IsIn(PRODUCTION_STATUS_VALUES, {
        message: '生产订单状态只能为1-待生产,2-生产中,3-检验中,4-包装中,5-待出库,6-已出库,9-已取消',
    })
    @IsOptional()
    production_status: number;

    /** 生产订单状态列表,逗号分隔(可选,多状态筛选,与 production_status 二选一) */
    @IsString()
    @Matches(/^\d+(,\d+)*$/, { message: '状态列表格式必须为逗号分隔数字' })
    @IsOptional()
    production_status_list: string;

    /** 关联销售订单ID(可选,查某订单名下的生产订单) */
    @IsString()
    @MaxLength(32, { message: '销售订单ID长度不能超过32' })
    @IsOptional()
    sales_order_id: string;

    /** 关键字,对生产订单编号/销售订单编号/产品名称模糊匹配(可选) */
    @IsString()
    @MaxLength(100, { message: '关键字长度不能超过100' })
    @IsOptional()
    keyword: string;
}

/**
 * 生产订单详情请求DTO(GET /production/detail)
 *
 * 详情不使用操作人信息,仅按订单ID查询;GET query 参数天然为字符串,无需 @IsString
 */
export class ProductionDetailDto {
    /** 生产订单ID */
    @IsNotEmpty({ message: '生产订单ID不能为空' })
    production_id: string;
}

/**
 * 取消生产订单请求DTO(POST /production/cancel)
 */
export class ProductionIdDto {
    /** 操作人用户ID(取消必填,用于 admin 权限校验) */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 生产订单ID */
    @IsString()
    @IsNotEmpty({ message: '生产订单ID不能为空' })
    production_id: string;
}

/**
 * 销售订单ID请求DTO(GET /production/listByOrder)
 *
 * GET query 参数天然为字符串,无需 @IsString 类型校验,仅校验非空
 */
export class SalesOrderIdDto {
    /** 关联销售订单ID */
    @IsNotEmpty({ message: '销售订单ID不能为空' })
    sales_order_id: string;
}

// ============ 生产步骤 ============

/**
 * 新增生产步骤DTO(POST /production/step/add)
 *
 * 新步骤追加到步骤序列末尾;仅待生产/生产中状态可添加
 */
export class AddStepDto {
    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 生产订单ID */
    @IsString()
    @IsNotEmpty({ message: '生产订单ID不能为空' })
    production_id: string;

    /** 步骤名称 */
    @IsString()
    @IsNotEmpty({ message: '步骤名称不能为空' })
    @MaxLength(50, { message: '步骤名称长度不能超过50' })
    step_name: string;

    /** 步骤类型:1-普通,2-备料BOM,3-制备 */
    @Type(() => Number)
    @IsInt()
    @IsIn(STEP_TYPE_VALUES, { message: '步骤类型只能为1-普通,2-备料BOM,3-制备' })
    step_type: number;

    /** 截止日期 YYYY-MM-DD(可选) */
    @IsString()
    @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '截止日期格式必须为YYYY-MM-DD' })
    @IsOptional()
    deadline?: string;

    /** 负责人用户ID(可选) */
    @IsString()
    @MaxLength(32, { message: '负责人ID长度不能超过32' })
    @IsOptional()
    owner_user_id?: string;

    /** 是否添加待办:1-否,2-是(默认2-是) */
    @Type(() => Number)
    @IsInt()
    @IsIn(YES_NO_VALUES, { message: '是否添加待办只能为1-否,2-是' })
    @IsOptional()
    add_todo?: number;

    /** 制备方式:1-自制,2-外包(仅制备型步骤) */
    @Type(() => Number)
    @IsInt()
    @IsIn(MAKE_TYPE_VALUES, { message: '制备方式只能为1-自制,2-外包' })
    @IsOptional()
    make_type?: number;

    /** 供应商名称/备注(仅制备型步骤,可选) */
    @IsString()
    @MaxLength(200, { message: '供应商备注长度不能超过200' })
    @IsOptional()
    supplier_note?: string;
}

/**
 * 修改生产步骤DTO(POST /production/step/update)
 *
 * 仅更新传入字段;已完成步骤不可修改;
 * add_todo=2 且负责人+截止日期齐全时自动创建/联动待办,关闭时删除未完成待办
 */
export class UpdateStepDto {
    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 步骤ID */
    @IsString()
    @IsNotEmpty({ message: '步骤ID不能为空' })
    step_id: string;

    /** 步骤名称(可选) */
    @IsString()
    @MaxLength(50, { message: '步骤名称长度不能超过50' })
    @IsOptional()
    step_name?: string;

    /** 截止日期 YYYY-MM-DD(可选) */
    @IsString()
    @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '截止日期格式必须为YYYY-MM-DD' })
    @IsOptional()
    deadline?: string;

    /** 负责人用户ID(可选) */
    @IsString()
    @MaxLength(32, { message: '负责人ID长度不能超过32' })
    @IsOptional()
    owner_user_id?: string;

    /** 是否添加待办:1-否,2-是(可选) */
    @Type(() => Number)
    @IsInt()
    @IsIn(YES_NO_VALUES, { message: '是否添加待办只能为1-否,2-是' })
    @IsOptional()
    add_todo?: number;

    /** 待办备注(可选,add_todo=2联动生成待办时写入待办备注,传空串表示清空) */
    @IsString()
    @MaxLength(200, { message: '待办备注长度不能超过200' })
    @IsOptional()
    todo_remark?: string;

    /** 制备方式:1-自制,2-外包(可选) */
    @Type(() => Number)
    @IsInt()
    @IsIn(MAKE_TYPE_VALUES, { message: '制备方式只能为1-自制,2-外包' })
    @IsOptional()
    make_type?: number;

    /** 供应商名称/备注(可选) */
    @IsString()
    @MaxLength(200, { message: '供应商备注长度不能超过200' })
    @IsOptional()
    supplier_note?: string;
}

/**
 * 完成/删除步骤DTO(POST /production/step/complete、/production/step/delete)
 *
 * 完成须前序步骤全部完成;备料BOM步骤完成时合并出库;
 * 仅待删除步骤未完成且订单处于待生产/生产中时可删除
 */
export class StepIdDto {
    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 步骤ID */
    @IsString()
    @IsNotEmpty({ message: '步骤ID不能为空' })
    step_id: string;
}

// ============ 备料补充零件 / 包装材料 ============

/**
 * 新增材料行DTO(POST /production/step/material/add、/production/package/material/add)
 *
 * 材料从库存零件SKU选择;备料补充零件挂备料BOM步骤,包装材料挂生产订单
 */
export class AddMaterialDto {
    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 备料步骤ID(备料补充零件时必填,包装材料不传) */
    @IsString()
    @MaxLength(32, { message: '步骤ID长度不能超过32' })
    @IsOptional()
    step_id?: string;

    /** 生产订单ID(包装材料时必填) */
    @IsString()
    @MaxLength(32, { message: '生产订单ID长度不能超过32' })
    @IsOptional()
    production_id?: string;

    /** 零件ID */
    @IsString()
    @IsNotEmpty({ message: '零件ID不能为空' })
    item_id: string;

    /** 零件规格ID */
    @IsString()
    @IsNotEmpty({ message: '规格ID不能为空' })
    spec_id: string;

    /** 数量,不小于1 */
    @Type(() => Number)
    @IsInt({ message: '数量必须是整数' })
    @Min(1, { message: '数量不能小于1' })
    quantity: number;
}

/**
 * 删除材料行DTO(POST /production/step/material/delete、/production/package/material/delete)
 */
export class MaterialIdDto {
    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 材料行ID */
    @IsString()
    @IsNotEmpty({ message: '材料行ID不能为空' })
    material_id: string;
}

// ============ 检验 ============

/**
 * 修改检验项DTO(POST /production/inspection/update)
 *
 * 仅更新传入字段;仅检验中状态且 admin 可操作
 */
export class UpdateInspectionDto {
    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 检验项ID */
    @IsString()
    @IsNotEmpty({ message: '检验项ID不能为空' })
    inspection_id: string;

    /** 检验项名称(可选) */
    @IsString()
    @MaxLength(100, { message: '检验项名称长度不能超过100' })
    @IsOptional()
    item_name?: string;

    /** 判定基准(可选) */
    @IsString()
    @MaxLength(500, { message: '判定基准长度不能超过500' })
    @IsOptional()
    criteria?: string;

    /** 是否合格:1-未判定,2-合格,3-不合格(可选) */
    @Type(() => Number)
    @IsInt()
    @IsIn(INSPECT_RESULT_VALUES, { message: '是否合格只能为1-未判定,2-合格,3-不合格' })
    @IsOptional()
    is_passed?: number;

    /** 备注(可选) */
    @IsString()
    @MaxLength(500, { message: '备注长度不能超过500' })
    @IsOptional()
    remark?: string;
}

/**
 * 新增检验项DTO(POST /production/inspection/add)
 */
export class AddInspectionDto {
    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 生产订单ID */
    @IsString()
    @IsNotEmpty({ message: '生产订单ID不能为空' })
    production_id: string;

    /** 检验项名称 */
    @IsString()
    @IsNotEmpty({ message: '检验项名称不能为空' })
    @MaxLength(100, { message: '检验项名称长度不能超过100' })
    item_name: string;

    /** 判定基准(可选) */
    @IsString()
    @MaxLength(500, { message: '判定基准长度不能超过500' })
    @IsOptional()
    criteria?: string;
}

/**
 * 完成检验/删除检验项请求
 * - complete: production_id;delete: inspection_id(二选一必填)
 */
export class InspectionActionDto {
    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 生产订单ID(完成检验时必填) */
    @IsString()
    @MaxLength(32, { message: '生产订单ID长度不能超过32' })
    @IsOptional()
    production_id?: string;

    /** 检验项ID(删除检验项时必填) */
    @IsString()
    @MaxLength(32, { message: '检验项ID长度不能超过32' })
    @IsOptional()
    inspection_id?: string;
}

// ============ 包装 / 发货 ============

/**
 * 检验/包装阶段设置DTO(POST /production/phase/update)
 *
 * 检验/包装各作为整阶段设置一份(挂在生产订单上),检验项不单独设置;
 * 仅更新传入字段;待办备注传空字符串表示清空;
 * 开启待办且负责人+截止日期齐全时自动联动待办,阶段完成时自动完结
 */
export class UpdatePhaseSettingDto {
    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 生产订单ID */
    @IsString()
    @IsNotEmpty({ message: '生产订单ID不能为空' })
    production_id: string;

    /** 目标阶段:1-检验,2-包装 */
    @Type(() => Number)
    @IsInt()
    @IsIn(PRODUCTION_PHASE_VALUES, { message: '阶段只能为1-检验或2-包装' })
    phase: number;

    /** 截止日期 YYYY-MM-DD(可选) */
    @IsString()
    @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '截止日期格式必须为YYYY-MM-DD' })
    @IsOptional()
    deadline?: string;

    /** 负责人用户ID(可选,传空字符串表示清空) */
    @IsString()
    @MaxLength(32, { message: '负责人ID长度不能超过32' })
    @IsOptional()
    owner_user_id?: string;

    /** 是否添加待办:1-否,2-是(可选) */
    @Type(() => Number)
    @IsInt()
    @IsIn(YES_NO_VALUES, { message: '是否添加待办只能为1-否,2-是' })
    @IsOptional()
    add_todo?: number;

    /** 待办备注(可选,传空字符串表示清空) */
    @IsString()
    @MaxLength(200, { message: '待办备注长度不能超过200' })
    @IsOptional()
    todo_remark?: string;
}

/**
 * 完成包装DTO(POST /production/package/complete)
 *
 * 仅包装中状态且 admin 可操作;仅标记包装完成,材料出库随订单出库统一手动执行
 */
export class CompletePackageDto {
    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 生产订单ID */
    @IsString()
    @IsNotEmpty({ message: '生产订单ID不能为空' })
    production_id: string;
}

/**
 * 生产订单出库请求DTO(POST /production/stockOut)
 *
 * 仅 admin 可操作;仅 5-待出库 状态可出库
 * items 为「零件+规格+仓库(可空=未分配)」明细,由前端按各仓库存分配后提交
 * 出库成功后生产订单 5-待出库 变为 6-已出库
 */
export class ProductionStockOutDto {
    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 生产订单ID */
    @IsString()
    @IsNotEmpty({ message: '生产订单ID不能为空' })
    production_id: string;

    /** 出库日期,YYYY-MM-DD(可选,默认当天) */
    @IsOptional()
    @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '出库日期格式不正确' })
    date?: string;

    /** 出库明细(零件+规格+仓库+数量) */
    @IsArray({ message: '出库零件列表必须是数组' })
    @IsNotEmpty({ message: '出库零件列表不能为空' })
    @ValidateNested({ each: true })
    @Type(() => StockOutItemEntryDto)
    items: StockOutItemEntryDto[];
}

/**
 * 销售订单发货DTO(POST /production/ship)
 *
 * 仅 admin 可操作;该订单关联的全部生产订单须为 6-已出库
 * (无生产订单的订单可直接发货);发货后销售订单置 2-已发货(生产订单状态由出库操作推进)
 */
export class ShipOrderDto {
    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 销售订单ID */
    @IsString()
    @IsNotEmpty({ message: '销售订单ID不能为空' })
    order_id: string;

    /** 发货单号(手填快递/物流单号) */
    @IsString()
    @IsNotEmpty({ message: '发货单号不能为空' })
    @MaxLength(50, { message: '发货单号长度不能超过50' })
    shipment_no: string;

    /** 发货图片relation_id列表(至少1张,最多9张) */
    @IsArray({ message: '发货图片必须是数组' })
    @ArrayMinSize(1, { message: '请至少上传一张发货图片' })
    @ArrayMaxSize(9, { message: '发货图片最多9张' })
    @IsString({ each: true, message: '发货图片ID必须是字符串' })
    shipment_images: string[];
}
