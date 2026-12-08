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
    MaxLength,
    Min,
    ValidateNested,
} from 'class-validator';
import { PageDto } from './base.dto';
import { QUOTATION_BIZ_STATUS_VALUES } from '../interfaces/quotation.enum';

/** 报价单金额上限(NUMERIC(12,2) 最大 9999999999.99) */
export const QUOTE_MAX_AMOUNT = 9999999999.99;

/**
 * 报价明细行DTO
 *
 * 行金额(quantity*price)由服务端按数量×单价计算落库,不接收客户端传值;
 * 产品/规格为自由文本,不关联产品库
 */
export class QuotationItemDto {
    /** 产品名称 */
    @IsString()
    @IsNotEmpty({ message: '产品名称不能为空' })
    @MaxLength(100, { message: '产品名称长度不能超过100' })
    product_name: string;

    /** 详情规格1(可选) */
    @IsString()
    @MaxLength(200, { message: '详情规格1长度不能超过200' })
    @IsOptional()
    spec1?: string;

    /** 详情规格2(可选) */
    @IsString()
    @MaxLength(200, { message: '详情规格2长度不能超过200' })
    @IsOptional()
    spec2?: string;

    /** 单位(可选,如:片/件) */
    @IsString()
    @MaxLength(20, { message: '单位长度不能超过20' })
    @IsOptional()
    unit?: string;

    /** 数量,正整数 */
    @Type(() => Number)
    @IsInt({ message: '数量必须为整数' })
    @Min(1, { message: '数量必须大于0' })
    quantity: number;

    /** 单价,最多两位小数,不小于0 */
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 }, { message: '单价最多两位小数' })
    @Min(0, { message: '单价不能为负数' })
    price: number;

    /** 行备注(可选) */
    @IsString()
    @MaxLength(500, { message: '行备注长度不能超过500' })
    @IsOptional()
    remark?: string;
}

/**
 * 新建报价单请求DTO(POST /quote/create)
 *
 * 编号 BJ+8位日期+3位当日递增 由服务端生成;客户信息从客户档案带出快照;
 * 行金额与总金额由服务端自动计算;业务状态初始为 1-已报价
 */
export class CreateQuotationDto {
    /** 创建人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 客户档案ID(联系人/电话/地址从档案带出快照) */
    @IsString()
    @IsNotEmpty({ message: '客户不能为空' })
    customer_id: string;

    /** 报价日期,格式 YYYY-MM-DD(默认传当天,允许补录历史) */
    @IsString()
    @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '报价日期格式必须为YYYY-MM-DD' })
    quote_date: string;

    /** 相关说明/货期(可选,如:货期7天内) */
    @IsString()
    @MaxLength(500, { message: '相关说明长度不能超过500' })
    @IsOptional()
    delivery_note?: string;

    /** 相关开票说明(可选,如:以上报价为含1%普/专票,含运费) */
    @IsString()
    @MaxLength(500, { message: '开票说明长度不能超过500' })
    @IsOptional()
    invoice_note?: string;

    /** 报价有效期天数,默认15 */
    @Type(() => Number)
    @IsInt({ message: '报价有效期必须为整数天' })
    @Min(1, { message: '报价有效期必须大于0天' })
    @IsOptional()
    valid_days?: number;

    /** 报价明细行,至少一行 */
    @IsArray({ message: '报价明细不能为空' })
    @ArrayMinSize(1, { message: '报价明细至少填写一行' })
    @ValidateNested({ each: true, message: '报价明细行存在非法项' })
    @Type(() => QuotationItemDto)
    items: QuotationItemDto[];
}

/**
 * 修改报价单请求DTO(POST /quote/update)
 *
 * 全部字段可选,仅更新传入的字段;items 传入时整单替换明细(旧行软删);
 * 已成交(biz_status=2)的报价单锁定明细/客户/报价日期,仅允许修改说明类字段
 */
export class UpdateQuotationDto {
    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 报价单ID */
    @IsString()
    @IsNotEmpty({ message: '报价单ID不能为空' })
    quote_id: string;

    /** 客户档案ID(可选;传入时重新带出客户快照) */
    @IsString()
    @IsOptional()
    customer_id?: string;

    /** 报价日期,格式 YYYY-MM-DD(可选) */
    @IsString()
    @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '报价日期格式必须为YYYY-MM-DD' })
    @IsOptional()
    quote_date?: string;

    /** 相关说明/货期(可选) */
    @IsString()
    @MaxLength(500, { message: '相关说明长度不能超过500' })
    @IsOptional()
    delivery_note?: string;

    /** 相关开票说明(可选) */
    @IsString()
    @MaxLength(500, { message: '开票说明长度不能超过500' })
    @IsOptional()
    invoice_note?: string;

    /** 报价有效期天数(可选) */
    @Type(() => Number)
    @IsInt({ message: '报价有效期必须为整数天' })
    @Min(1, { message: '报价有效期必须大于0天' })
    @IsOptional()
    valid_days?: number;

    /** 报价明细行(可选;传入时整单替换) */
    @IsArray({ message: '报价明细格式不正确' })
    @ArrayMinSize(1, { message: '报价明细至少填写一行' })
    @ValidateNested({ each: true, message: '报价明细行存在非法项' })
    @Type(() => QuotationItemDto)
    @IsOptional()
    items?: QuotationItemDto[];
}

/**
 * 报价单列表查询DTO(GET /quote/list,Query 参数)
 *
 * 只查正常状态(status=1);筛选条件均可选
 */
export class ListQuotationDto extends PageDto {
    /** 业务状态:1-已报价,2-成交,3-未成交(可选,不传则不过滤) */
    @Type(() => Number)
    @IsInt()
    @IsIn(QUOTATION_BIZ_STATUS_VALUES, { message: '业务状态只能为1-已报价,2-成交,3-未成交' })
    @IsOptional()
    biz_status: number;

    /** 关键字,对报价单编号/客户名称模糊匹配(可选) */
    @IsString()
    @MaxLength(100, { message: '关键字长度不能超过100' })
    @IsOptional()
    keyword: string;
}

/**
 * 报价单ID请求DTO
 */
export class QuoteIdDto {
    /** 报价单ID */
    @IsString()
    @IsNotEmpty({ message: '报价单ID不能为空' })
    quote_id: string;
}

/**
 * 报价单业务状态变更请求DTO(POST /quote/updateStatus)
 *
 * 状态可在 已报价/成交/未成交 间自由改回;标记成交时服务端自动生成销售订单
 * (同一报价单只生成一张,重复成交直接关联既有订单);
 * order_title 仅成交时生效,为生成订单的订单名称
 */
export class UpdateQuoteBizStatusDto {
    /** 操作人用户ID(成交生成订单时记录为订单创建人) */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 报价单ID */
    @IsString()
    @IsNotEmpty({ message: '报价单ID不能为空' })
    quote_id: string;

    /** 目标业务状态:1-已报价,2-成交,3-未成交 */
    @Type(() => Number)
    @IsInt()
    @IsIn(QUOTATION_BIZ_STATUS_VALUES, { message: '业务状态只能为1-已报价,2-成交,3-未成交' })
    biz_status: number;

    /** 生成订单的订单名称(可选,仅成交时生效;不传由服务端按客户名称生成默认值) */
    @IsString()
    @MaxLength(100, { message: '订单名称长度不能超过100' })
    @IsOptional()
    order_title?: string;
}
