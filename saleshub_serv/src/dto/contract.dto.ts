import { Type } from 'class-transformer';
import {
    ArrayMinSize,
    IsArray,
    IsIn,
    IsInt,
    IsNotEmpty,
    IsNumber,
    IsOptional,
    IsString,
    Matches,
    Max,
    MaxLength,
    Min,
    ValidateNested,
} from 'class-validator';
import { PageDto } from './base.dto';
import {
    CONTRACT_BIZ_STATUS_VALUES,
    CONTRACT_CATEGORY_VALUES,
    REMIT_TYPE_VALUES,
} from '../interfaces/contract.enum';
import { YES_NO_VALUES } from '../interfaces/common.enum';

/** 合同金额上限(NUMERIC(12,2) 最大 9999999999.99) */
export const CONTRACT_MAX_AMOUNT = 9999999999.99;

/** 日期字段格式(YYYY-MM-DD)校验用 */
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * 合同明细行DTO(仅收入类)
 *
 * 产品名称/产品编码/SN码全部手填,不关联产品库;无数量/单价/金额字段
 */
export class ContractItemDto {
    /** 产品名称(行内必填) */
    @IsString()
    @IsNotEmpty({ message: '产品名称不能为空' })
    @MaxLength(100, { message: '产品名称长度不能超过100' })
    product_name: string;

    /** 产品编码(可选,自由文本) */
    @IsString()
    @MaxLength(100, { message: '产品编码长度不能超过100' })
    @IsOptional()
    product_code?: string;

    /** SN码数组(可选,前端逐个录入) */
    @IsArray({ message: 'SN码格式不正确' })
    @IsString({ each: true, message: 'SN码必须为字符串' })
    @MaxLength(100, { each: true, message: '单个SN码长度不能超过100' })
    @IsOptional()
    sn_codes?: string[];
}

/**
 * 新建合同请求DTO(POST /contract/create)
 *
 * 编号由服务端按 {年份}{前缀}-{4位年度序号} 生成;
 * 分类专属字段的归属(收入/支出/其余三类)由服务层校验,DTO 层不做条件必填
 */
export class CreateContractDto {
    /** 创建人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 合同分类:1-收入,2-支出,3-人力,4-资产,5-其他(创建后不可改) */
    @Type(() => Number)
    @IsInt()
    @IsIn(CONTRACT_CATEGORY_VALUES, { message: '合同分类只能为1-收入,2-支出,3-人力,4-资产,5-其他' })
    category: number;

    /** 子类型(可选,须为该分类下的固定枚举选项) */
    @IsString()
    @MaxLength(50, { message: '子类型长度不能超过50' })
    @IsOptional()
    sub_type?: string;

    /** 描述(合同名称/摘要,必填) */
    @IsString()
    @IsNotEmpty({ message: '描述不能为空' })
    @MaxLength(200, { message: '描述长度不能超过200' })
    description: string;

    /** 签订日期,格式 YYYY-MM-DD(必填) */
    @IsString()
    @Matches(DATE_PATTERN, { message: '签订日期格式必须为YYYY-MM-DD' })
    sign_date: string;

    /** 对方单位(收入/支出类,自由文本;其余三类不可传) */
    @IsString()
    @MaxLength(100, { message: '对方单位长度不能超过100' })
    @IsOptional()
    counterparty?: string;

    /** 联系人(收入/支出类) */
    @IsString()
    @MaxLength(50, { message: '联系人长度不能超过50' })
    @IsOptional()
    contact_name?: string;

    /** 联系方式(收入/支出类) */
    @IsString()
    @MaxLength(20, { message: '联系方式长度不能超过20' })
    @IsOptional()
    contact_phone?: string;

    /** 预付金额(收入/支出类,与终付/总额独立不校验加总) */
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 }, { message: '预付金额最多两位小数' })
    @Min(0, { message: '预付金额不能为负数' })
    @Max(CONTRACT_MAX_AMOUNT, { message: '预付金额超出上限' })
    @IsOptional()
    prepay_amount?: number;

    /** 终付金额(收入/支出类) */
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 }, { message: '终付金额最多两位小数' })
    @Min(0, { message: '终付金额不能为负数' })
    @Max(CONTRACT_MAX_AMOUNT, { message: '终付金额超出上限' })
    @IsOptional()
    final_amount?: number;

    /** 合同总额(含税,收入/支出类) */
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 }, { message: '合同总额最多两位小数' })
    @Min(0, { message: '合同总额不能为负数' })
    @Max(CONTRACT_MAX_AMOUNT, { message: '合同总额超出上限' })
    @IsOptional()
    total_amount?: number;

    /** 发票要求(收入类,自由文本) */
    @IsString()
    @MaxLength(200, { message: '发票要求长度不能超过200' })
    @IsOptional()
    invoice_requirement?: string;

    /** 终止日期(收入/支出类,实际终止日) */
    @IsString()
    @Matches(DATE_PATTERN, { message: '终止日期格式必须为YYYY-MM-DD' })
    @IsOptional()
    end_date?: string;

    /** 预结束日(收入类,预计履行结束日) */
    @IsString()
    @Matches(DATE_PATTERN, { message: '预结束日格式必须为YYYY-MM-DD' })
    @IsOptional()
    planned_end_date?: string;

    /** 预催款日期(收入类,进入15天窗口前端显示催款提醒) */
    @IsString()
    @Matches(DATE_PATTERN, { message: '预催款日期格式必须为YYYY-MM-DD' })
    @IsOptional()
    remind_date?: string;

    /** 是否开票(收入类):1-否,2-是 */
    @Type(() => Number)
    @IsInt()
    @IsIn(YES_NO_VALUES, { message: '是否开票只能为1-否或2-是' })
    @IsOptional()
    is_invoiced?: number;

    /** 汇款方式(支出类):1-对公,2-报销 */
    @Type(() => Number)
    @IsInt()
    @IsIn(REMIT_TYPE_VALUES, { message: '汇款方式只能为1-对公或2-报销' })
    @IsOptional()
    remit_type?: number;

    /** 是否收票(支出类):1-否,2-是 */
    @Type(() => Number)
    @IsInt()
    @IsIn(YES_NO_VALUES, { message: '是否收票只能为1-否或2-是' })
    @IsOptional()
    is_invoice_received?: number;

    /** 是否电子合同:1-否,2-是 */
    @Type(() => Number)
    @IsInt()
    @IsIn(YES_NO_VALUES, { message: '是否电子合同只能为1-否或2-是' })
    @IsOptional()
    is_electronic?: number;

    /** 是否纸质合同:1-否,2-是 */
    @Type(() => Number)
    @IsInt()
    @IsIn(YES_NO_VALUES, { message: '是否纸质合同只能为1-否或2-是' })
    @IsOptional()
    is_paper?: number;

    /** 附件文件ID数组(可选,前端先经文件上传接口取得 relation_id) */
    @IsArray({ message: '附件格式不正确' })
    @IsString({ each: true, message: '附件ID必须为字符串' })
    @MaxLength(32, { each: true, message: '附件ID长度不正确' })
    @IsOptional()
    attachments?: string[];

    /** 合同明细行(仅收入类可传;行数不限,可为空) */
    @IsArray({ message: '合同明细格式不正确' })
    @ValidateNested({ each: true, message: '合同明细行存在非法项' })
    @Type(() => ContractItemDto)
    @IsOptional()
    items?: ContractItemDto[];

    /** 备注(可选) */
    @IsString()
    @MaxLength(500, { message: '备注长度不能超过500' })
    @IsOptional()
    remark?: string;
}

/**
 * 修改合同请求DTO(POST /contract/update)
 *
 * 全部字段可选,仅更新传入的字段;分类与编号不可改;
 * items 传入时整单替换明细(旧行软删);attachments 传入时整组替换
 */
export class UpdateContractDto {
    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 合同ID */
    @IsString()
    @IsNotEmpty({ message: '合同ID不能为空' })
    contract_id: string;

    /** 子类型(可选,须为该合同分类下的固定枚举选项) */
    @IsString()
    @MaxLength(50, { message: '子类型长度不能超过50' })
    @IsOptional()
    sub_type?: string;

    /** 描述(可选) */
    @IsString()
    @MaxLength(200, { message: '描述长度不能超过200' })
    @IsOptional()
    description?: string;

    /** 签订日期,格式 YYYY-MM-DD(可选) */
    @IsString()
    @Matches(DATE_PATTERN, { message: '签订日期格式必须为YYYY-MM-DD' })
    @IsOptional()
    sign_date?: string;

    /** 对方单位(收入/支出类) */
    @IsString()
    @MaxLength(100, { message: '对方单位长度不能超过100' })
    @IsOptional()
    counterparty?: string;

    /** 联系人(收入/支出类) */
    @IsString()
    @MaxLength(50, { message: '联系人长度不能超过50' })
    @IsOptional()
    contact_name?: string;

    /** 联系方式(收入/支出类) */
    @IsString()
    @MaxLength(20, { message: '联系方式长度不能超过20' })
    @IsOptional()
    contact_phone?: string;

    /** 预付金额(收入/支出类) */
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 }, { message: '预付金额最多两位小数' })
    @Min(0, { message: '预付金额不能为负数' })
    @Max(CONTRACT_MAX_AMOUNT, { message: '预付金额超出上限' })
    @IsOptional()
    prepay_amount?: number;

    /** 终付金额(收入/支出类) */
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 }, { message: '终付金额最多两位小数' })
    @Min(0, { message: '终付金额不能为负数' })
    @Max(CONTRACT_MAX_AMOUNT, { message: '终付金额超出上限' })
    @IsOptional()
    final_amount?: number;

    /** 合同总额(含税,收入/支出类) */
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 }, { message: '合同总额最多两位小数' })
    @Min(0, { message: '合同总额不能为负数' })
    @Max(CONTRACT_MAX_AMOUNT, { message: '合同总额超出上限' })
    @IsOptional()
    total_amount?: number;

    /** 发票要求(收入类,自由文本) */
    @IsString()
    @MaxLength(200, { message: '发票要求长度不能超过200' })
    @IsOptional()
    invoice_requirement?: string;

    /** 终止日期(收入/支出类) */
    @IsString()
    @Matches(DATE_PATTERN, { message: '终止日期格式必须为YYYY-MM-DD' })
    @IsOptional()
    end_date?: string;

    /** 预结束日(收入类) */
    @IsString()
    @Matches(DATE_PATTERN, { message: '预结束日格式必须为YYYY-MM-DD' })
    @IsOptional()
    planned_end_date?: string;

    /** 预催款日期(收入类) */
    @IsString()
    @Matches(DATE_PATTERN, { message: '预催款日期格式必须为YYYY-MM-DD' })
    @IsOptional()
    remind_date?: string;

    /** 是否开票(收入类):1-否,2-是 */
    @Type(() => Number)
    @IsInt()
    @IsIn(YES_NO_VALUES, { message: '是否开票只能为1-否或2-是' })
    @IsOptional()
    is_invoiced?: number;

    /** 汇款方式(支出类):1-对公,2-报销 */
    @Type(() => Number)
    @IsInt()
    @IsIn(REMIT_TYPE_VALUES, { message: '汇款方式只能为1-对公或2-报销' })
    @IsOptional()
    remit_type?: number;

    /** 是否收票(支出类):1-否,2-是 */
    @Type(() => Number)
    @IsInt()
    @IsIn(YES_NO_VALUES, { message: '是否收票只能为1-否或2-是' })
    @IsOptional()
    is_invoice_received?: number;

    /** 是否电子合同:1-否,2-是 */
    @Type(() => Number)
    @IsInt()
    @IsIn(YES_NO_VALUES, { message: '是否电子合同只能为1-否或2-是' })
    @IsOptional()
    is_electronic?: number;

    /** 是否纸质合同:1-否,2-是 */
    @Type(() => Number)
    @IsInt()
    @IsIn(YES_NO_VALUES, { message: '是否纸质合同只能为1-否或2-是' })
    @IsOptional()
    is_paper?: number;

    /** 附件文件ID数组(可选,传入时整组替换) */
    @IsArray({ message: '附件格式不正确' })
    @IsString({ each: true, message: '附件ID必须为字符串' })
    @MaxLength(32, { each: true, message: '附件ID长度不正确' })
    @IsOptional()
    attachments?: string[];

    /** 合同明细行(可选,仅收入类可传;传入时整单替换) */
    @IsArray({ message: '合同明细格式不正确' })
    @ValidateNested({ each: true, message: '合同明细行存在非法项' })
    @Type(() => ContractItemDto)
    @IsOptional()
    items?: ContractItemDto[];

    /** 备注(可选) */
    @IsString()
    @MaxLength(500, { message: '备注长度不能超过500' })
    @IsOptional()
    remark?: string;
}

/**
 * 合同列表查询DTO(GET /contract/list,Query 参数)
 *
 * 分类必传(前端五个分类页面各自固定传入);只查正常状态(status=1)
 */
export class ListContractDto extends PageDto {
    /** 合同分类:1-收入,2-支出,3-人力,4-资产,5-其他(必填) */
    @Type(() => Number)
    @IsInt()
    @IsIn(CONTRACT_CATEGORY_VALUES, { message: '合同分类只能为1-收入,2-支出,3-人力,4-资产,5-其他' })
    category: number;

    /** 合同状态:1-执行中,2-已终止(可选,不传则不过滤) */
    @Type(() => Number)
    @IsInt()
    @IsIn(CONTRACT_BIZ_STATUS_VALUES, { message: '合同状态只能为1-执行中或2-已终止' })
    @IsOptional()
    contract_status?: number;

    /** 关键字,对合同编号/对方单位/描述模糊匹配(可选) */
    @IsString()
    @MaxLength(100, { message: '关键字长度不能超过100' })
    @IsOptional()
    keyword?: string;
}

/**
 * 合同ID请求DTO(GET /contract/detail,Query 参数)
 */
export class ContractIdDto {
    /** 合同ID */
    @IsString()
    @IsNotEmpty({ message: '合同ID不能为空' })
    contract_id: string;
}

/**
 * 删除合同请求DTO(POST /contract/delete,软删除)
 */
export class DeleteContractDto {
    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 合同ID */
    @IsString()
    @IsNotEmpty({ message: '合同ID不能为空' })
    contract_id: string;
}

/**
 * 合同状态变更请求DTO(POST /contract/updateStatus)
 *
 * 执行中/已终止 间手动切换,传入相同状态幂等成功
 */
export class UpdateContractStatusDto {
    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 合同ID */
    @IsString()
    @IsNotEmpty({ message: '合同ID不能为空' })
    contract_id: string;

    /** 目标合同状态:1-执行中,2-已终止 */
    @Type(() => Number)
    @IsInt()
    @IsIn(CONTRACT_BIZ_STATUS_VALUES, { message: '合同状态只能为1-执行中或2-已终止' })
    contract_status: number;
}

/**
 * 绑定发票请求DTO(POST /contract/bindInvoice)
 *
 * 收入合同只可绑销项发票、支出合同只可绑进项发票;纯引用不改发票状态;
 * 重复绑定幂等跳过
 */
export class BindContractInvoiceDto {
    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 合同ID */
    @IsString()
    @IsNotEmpty({ message: '合同ID不能为空' })
    contract_id: string;

    /** 待绑定的发票ID数组 */
    @IsArray({ message: '发票ID数组不能为空' })
    @ArrayMinSize(1, { message: '请至少选择一张发票' })
    @IsString({ each: true, message: '发票ID必须为字符串' })
    @MaxLength(32, { each: true, message: '发票ID长度不正确' })
    invoice_ids: string[];
}

/**
 * 未绑定发票列表查询DTO(GET /contract/unboundInvoiceList,Query 参数)
 *
 * 分页查询指定分类方向下未被任何正常合同绑定的发票,供绑定弹窗选择
 */
export class ListUnboundContractInvoiceDto extends PageDto {
    /** 合同分类:1-收入,2-支出(决定查询的进销项方向);人力/资产/其他不支持关联发票 */
    @Type(() => Number)
    @IsInt()
    @IsIn(CONTRACT_CATEGORY_VALUES, { message: '合同分类只能为1-收入,2-支出,3-人力,4-资产,5-其他' })
    category: number;

    /** 关键字,对发票号码/销售方/购买方模糊匹配(可选) */
    @IsString()
    @MaxLength(100, { message: '关键字长度不能超过100' })
    @IsOptional()
    keyword?: string;
}

/**
 * 解绑发票请求DTO(POST /contract/unbindInvoice)
 *
 * 从合同移除指定发票关联;未绑定的ID幂等跳过
 */
export class UnbindContractInvoiceDto {
    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 合同ID */
    @IsString()
    @IsNotEmpty({ message: '合同ID不能为空' })
    contract_id: string;

    /** 待解绑的发票ID数组 */
    @IsArray({ message: '发票ID数组不能为空' })
    @ArrayMinSize(1, { message: '请至少选择一张发票' })
    @IsString({ each: true, message: '发票ID必须为字符串' })
    @MaxLength(32, { each: true, message: '发票ID长度不正确' })
    invoice_ids: string[];
}
