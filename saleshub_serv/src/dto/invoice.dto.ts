import { Type } from 'class-transformer';
import {
    ArrayMaxSize,
    ArrayMinSize,
    IsArray,
    IsIn,
    IsInt,
    IsNotEmpty,
    IsNumber,
    IsOptional,
    IsString,
    Matches,
    MaxLength,
    Min,
} from 'class-validator';
import { PageDto } from './base.dto';
import { INVOICE_DIRECTION_VALUES } from '../interfaces/invoice.enum';

/** 进销项方向:1-进项发票,2-销项发票 */

/**
 * 发票OCR识别请求DTO
 */
export class InvoiceOcrDto {
    @IsString()
    @IsNotEmpty({ message: '文件ID不能为空' })
    file_id: string;

    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    @IsString()
    @IsOptional()
    biz_type?: string;

    @IsString()
    @IsOptional()
    biz_id?: string;

    @IsString()
    @IsOptional()
    tag?: string;

    /** 进销项方向:1-进项,2-销项(可选,不传默认进项,兼容识别重试) */
    @Type(() => Number)
    @IsInt()
    @IsIn(INVOICE_DIRECTION_VALUES, {
        message: '进销项方向只能为1-进项或2-销项',
    })
    @IsOptional()
    invoice_direction?: number;

    /** 发票性质:1-实开,2-进项抵扣(可选,不传则入库留空;销项发票强制留空) */
    @Type(() => Number)
    @IsInt()
    @IsIn([1, 2], { message: '发票性质只能为1-实开或2-进项抵扣' })
    @IsOptional()
    invoice_nature?: number;

    /** 发票用途:1-办公资产费,2-差旅费,3-成本费,4-接待费,5-快递费,99-其他(可选,不传则入库留空;销项发票强制留空) */
    @Type(() => Number)
    @IsInt()
    @IsIn([1, 2, 3, 4, 5, 99], {
        message: '发票用途只能为1-办公资产费,2-差旅费,3-成本费,4-接待费,5-快递费,99-其他',
    })
    @IsOptional()
    invoice_purpose?: number;

    /** 是否对公转账:1-非对公,2-对公转账(可选,不传默认非对公,兼容识别重试;销项发票强制非对公) */
    @Type(() => Number)
    @IsInt()
    @IsIn([1, 2], { message: '对公转账标识只能为1-非对公或2-对公转账' })
    @IsOptional()
    is_corporate?: number;
}

/**
 * 发票上传识别请求DTO(单文件/批量上传共用,multipart 表单文本字段)
 *
 * 进销项方向必填(两个独立页面的上传入口各自固定方向);
 * 进项发票须提供发票性质、用途与对公转账标识(服务端校验);
 * 销项发票不收集这些字段,入库性质/用途强制留空、对公标识固定非对公
 */
export class InvoiceUploadDto {
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    @IsString()
    @IsOptional()
    tag?: string;

    @IsString()
    @IsOptional()
    biz_type?: string;

    @IsString()
    @IsOptional()
    biz_id?: string;

    /** 进销项方向:1-进项发票,2-销项发票 */
    @Type(() => Number)
    @IsInt()
    @IsIn(INVOICE_DIRECTION_VALUES, {
        message: '进销项方向只能为1-进项或2-销项',
    })
    invoice_direction: number;

    /** 发票性质:1-实开,2-进项抵扣(仅进项发票必填,销项不传) */
    @Type(() => Number)
    @IsInt()
    @IsIn([1, 2], { message: '发票性质只能为1-实开或2-进项抵扣' })
    @IsOptional()
    invoice_nature: number;

    /** 发票用途:1-办公资产费,2-差旅费,3-成本费,4-接待费,5-快递费,99-其他(仅进项发票必填,销项不传) */
    @Type(() => Number)
    @IsInt()
    @IsIn([1, 2, 3, 4, 5, 99], {
        message: '发票用途只能为1-办公资产费,2-差旅费,3-成本费,4-接待费,5-快递费,99-其他',
    })
    @IsOptional()
    invoice_purpose: number;

    /** 是否对公转账:1-非对公,2-对公转账(仅进项发票必填;销项不传,即使误传入库也固定非对公) */
    @Type(() => Number)
    @IsInt()
    @IsIn([1, 2], { message: '对公转账标识只能为1-非对公或2-对公转账' })
    @IsOptional()
    is_corporate: number;
}

/**
 * 发票列表查询DTO(GET /invoice/list,Query 参数)
 *
 * 不按用户过滤,查询全部正常状态发票;筛选条件均可选
 */
export class ListInvoiceDto extends PageDto {
    /** 进销项方向:1-进项发票,2-销项发票(可选,不传则不过滤;进项/销项独立页面各自固定传入) */
    @Type(() => Number)
    @IsInt()
    @IsIn(INVOICE_DIRECTION_VALUES, {
        message: '进销项方向只能为1-进项或2-销项',
    })
    @IsOptional()
    invoice_direction: number;

    /** 价税合计金额,精确匹配(可选,不传则不过滤) */
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 }, { message: '金额最多两位小数' })
    @Min(0, { message: '金额不能为负数' })
    @IsOptional()
    total_amount: number;

    /** 发票性质:1-实开,2-进项抵扣(可选,不传则不过滤) */
    @Type(() => Number)
    @IsInt()
    @IsIn([1, 2], { message: '发票性质只能为1-实开或2-进项抵扣' })
    @IsOptional()
    invoice_nature: number;

    /** 发票用途:1-办公资产费,2-差旅费,3-成本费,4-接待费,5-快递费,99-其他(可选,不传则不过滤) */
    @Type(() => Number)
    @IsInt()
    @IsIn([1, 2, 3, 4, 5, 99], {
        message: '发票用途只能为1-办公资产费,2-差旅费,3-成本费,4-接待费,5-快递费,99-其他',
    })
    @IsOptional()
    invoice_purpose: number;

    /** 是否对公转账:1-非对公,2-对公转账(可选,不传则不过滤) */
    @Type(() => Number)
    @IsInt()
    @IsIn([1, 2], { message: '对公转账标识只能为1-非对公或2-对公转账' })
    @IsOptional()
    is_corporate: number;

    /** 开票日期起(含),格式 YYYY-MM-DD(可选) */
    @IsString()
    @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '开票日期起格式必须为YYYY-MM-DD' })
    @IsOptional()
    start_date: string;

    /** 开票日期止(含),格式 YYYY-MM-DD(可选) */
    @IsString()
    @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '开票日期止格式必须为YYYY-MM-DD' })
    @IsOptional()
    end_date: string;

    /** 关键字,对发票号码/销售方名称/购买方名称模糊匹配(可选) */
    @IsString()
    @MaxLength(100, { message: '关键字长度不能超过100' })
    @IsOptional()
    keyword: string;

    /** 标签,对标签模糊匹配(可选) */
    @IsString()
    @MaxLength(50, { message: '标签长度不能超过50' })
    @IsOptional()
    tag: string;

    /** 是否报税:1-未报税,2-已报税(可选,不传则不过滤) */
    @Type(() => Number)
    @IsInt()
    @IsIn([1, 2], { message: '报税状态只能为1-未报税或2-已报税' })
    @IsOptional()
    is_tax_filed: number;

    /** 是否报销:1-未报销,2-已报销(可选,不传则不过滤) */
    @Type(() => Number)
    @IsInt()
    @IsIn([1, 2], { message: '报销状态只能为1-未报销或2-已报销' })
    @IsOptional()
    is_reimbursed: number;
}

/**
 * 发票列表导出DTO(GET /invoice/export,Query 参数)
 *
 * 筛选条件与列表查询(ListInvoiceDto)完全一致,按条件导出全部匹配发票,不分页
 */
export class ExportInvoiceDto {
    /** 进销项方向:1-进项发票,2-销项发票(可选,不传则不过滤) */
    @Type(() => Number)
    @IsInt()
    @IsIn(INVOICE_DIRECTION_VALUES, {
        message: '进销项方向只能为1-进项或2-销项',
    })
    @IsOptional()
    invoice_direction: number;

    /** 价税合计金额,精确匹配(可选,不传则不过滤) */
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 }, { message: '金额最多两位小数' })
    @Min(0, { message: '金额不能为负数' })
    @IsOptional()
    total_amount: number;

    /** 发票性质:1-实开,2-进项抵扣(可选,不传则不过滤) */
    @Type(() => Number)
    @IsInt()
    @IsIn([1, 2], { message: '发票性质只能为1-实开或2-进项抵扣' })
    @IsOptional()
    invoice_nature: number;

    /** 发票用途:1-办公资产费,2-差旅费,3-成本费,4-接待费,5-快递费,99-其他(可选,不传则不过滤) */
    @Type(() => Number)
    @IsInt()
    @IsIn([1, 2, 3, 4, 5, 99], {
        message: '发票用途只能为1-办公资产费,2-差旅费,3-成本费,4-接待费,5-快递费,99-其他',
    })
    @IsOptional()
    invoice_purpose: number;

    /** 是否对公转账:1-非对公,2-对公转账(可选,不传则不过滤) */
    @Type(() => Number)
    @IsInt()
    @IsIn([1, 2], { message: '对公转账标识只能为1-非对公或2-对公转账' })
    @IsOptional()
    is_corporate: number;

    /** 开票日期起(含),格式 YYYY-MM-DD(可选) */
    @IsString()
    @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '开票日期起格式必须为YYYY-MM-DD' })
    @IsOptional()
    start_date: string;

    /** 开票日期止(含),格式 YYYY-MM-DD(可选) */
    @IsString()
    @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '开票日期止格式必须为YYYY-MM-DD' })
    @IsOptional()
    end_date: string;

    /** 关键字,对发票号码/销售方名称/购买方名称模糊匹配(可选) */
    @IsString()
    @MaxLength(100, { message: '关键字长度不能超过100' })
    @IsOptional()
    keyword: string;

    /** 标签,对标签模糊匹配(可选) */
    @IsString()
    @MaxLength(50, { message: '标签长度不能超过50' })
    @IsOptional()
    tag: string;

    /** 是否报税:1-未报税,2-已报税(可选,不传则不过滤) */
    @Type(() => Number)
    @IsInt()
    @IsIn([1, 2], { message: '报税状态只能为1-未报税或2-已报税' })
    @IsOptional()
    is_tax_filed: number;

    /** 是否报销:1-未报销,2-已报销(可选,不传则不过滤) */
    @Type(() => Number)
    @IsInt()
    @IsIn([1, 2], { message: '报销状态只能为1-未报销或2-已报销' })
    @IsOptional()
    is_reimbursed: number;
}

/**
 * 发票批量报税请求DTO(POST /invoice/taxFile)
 *
 * 列表多选发票后批量设置报税状态;取消报税时同时清空报税时间与操作人
 */
export class TaxFileInvoiceDto {
    /** 发票ID列表(1~200个) */
    @IsArray()
    @ArrayMinSize(1, { message: '发票ID列表不能为空' })
    @ArrayMaxSize(200, { message: '单次最多操作200张发票' })
    @IsString({ each: true })
    @IsNotEmpty({ each: true, message: '发票ID不能为空字符串' })
    invoice_ids: string[];

    /** 目标报税状态:1-未报税(取消报税),2-已报税 */
    @Type(() => Number)
    @IsInt()
    @IsIn([1, 2], { message: '报税状态只能为1-未报税或2-已报税' })
    is_tax_filed: number;

    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '操作人用户ID不能为空' })
    user_id: string;
}

/**
 * 发票批量报销请求DTO(POST /invoice/reimburse)
 *
 * 列表多选发票后批量设置报销状态;取消报销时同时清空报销时间与操作人
 */
export class ReimburseInvoiceDto {
    /** 发票ID列表(1~200个) */
    @IsArray()
    @ArrayMinSize(1, { message: '发票ID列表不能为空' })
    @ArrayMaxSize(200, { message: '单次最多操作200张发票' })
    @IsString({ each: true })
    @IsNotEmpty({ each: true, message: '发票ID不能为空字符串' })
    invoice_ids: string[];

    /** 目标报销状态:1-未报销(取消报销),2-已报销 */
    @Type(() => Number)
    @IsInt()
    @IsIn([1, 2], { message: '报销状态只能为1-未报销或2-已报销' })
    is_reimbursed: number;

    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '操作人用户ID不能为空' })
    user_id: string;
}

/**
 * 发票编辑请求DTO(POST /invoice/update)
 *
 * 可编辑字段仅限业务属性:对公转账标识、发票性质、发票用途、标签;
 * OCR 识别出的票面字段(发票号码/金额/买卖方等)不可编辑。
 * 所有可编辑字段均可选,未提供的字段不修改(标签传空字符串表示清空);
 * 发票性质与用途仅进项发票可设置(同上传规则,销项发票强制留空)
 */
export class UpdateInvoiceDto {
    @IsString()
    @IsNotEmpty({ message: '发票ID不能为空' })
    invoice_id: string;

    /** 是否对公转账:1-非对公,2-对公转账(可选,不传则不修改;对公转账发票无需报销) */
    @Type(() => Number)
    @IsInt()
    @IsIn([1, 2], { message: '对公转账标识只能为1-非对公或2-对公转账' })
    @IsOptional()
    is_corporate: number;

    /** 发票性质:1-实开,2-进项抵扣(可选,不传则不修改;仅进项发票可设置) */
    @Type(() => Number)
    @IsInt()
    @IsIn([1, 2], { message: '发票性质只能为1-实开或2-进项抵扣' })
    @IsOptional()
    invoice_nature: number;

    /** 发票用途:1-办公资产费,2-差旅费,3-成本费,4-接待费,5-快递费,99-其他(可选,不传则不修改;仅进项发票可设置) */
    @Type(() => Number)
    @IsInt()
    @IsIn([1, 2, 3, 4, 5, 99], {
        message: '发票用途只能为1-办公资产费,2-差旅费,3-成本费,4-接待费,5-快递费,99-其他',
    })
    @IsOptional()
    invoice_purpose: number;

    /** 标签(可选,不传则不修改,传空字符串清空) */
    @IsString()
    @MaxLength(50, { message: '标签长度不能超过50' })
    @IsOptional()
    tag: string;

    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '操作人用户ID不能为空' })
    user_id: string;
}

/**
 * 发票详情请求DTO(GET /invoice/detail,Query 参数)
 */
export class InvoiceIdDto {
    @IsString()
    @IsNotEmpty({ message: '发票ID不能为空' })
    invoice_id: string;
}
