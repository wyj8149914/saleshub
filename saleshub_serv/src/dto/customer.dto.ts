import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { PageDto } from './base.dto';
import { COMMON_STATUS_VALUES } from '../interfaces/common.enum';

/**
 * 新建客户档案请求DTO(POST /customer/create)
 *
 * 客户档案是报价单等销售单据的客户主数据;
 * 单据上以快照冗余客户信息,档案后续变更不影响历史单据
 */
export class CreateCustomerDto {
    /** 客户名称 */
    @IsString()
    @IsNotEmpty({ message: '客户名称不能为空' })
    @MaxLength(100, { message: '客户名称长度不能超过100' })
    customer_name: string;

    /** 联系人 */
    @IsString()
    @IsNotEmpty({ message: '联系人不能为空' })
    @MaxLength(50, { message: '联系人长度不能超过50' })
    contact_name: string;

    /** 联系方式 */
    @IsString()
    @IsNotEmpty({ message: '联系方式不能为空' })
    @MaxLength(20, { message: '联系方式长度不能超过20' })
    contact_phone: string;

    /** 客户地址(可选,报价单PDF展示用) */
    @IsString()
    @MaxLength(255, { message: '客户地址长度不能超过255' })
    @IsOptional()
    address?: string;

    /** 备注(可选) */
    @IsString()
    @MaxLength(500, { message: '备注长度不能超过500' })
    @IsOptional()
    remark?: string;
}

/**
 * 修改客户档案请求DTO(POST /customer/update)
 *
 * 全部业务字段可选,仅更新传入的字段
 */
export class UpdateCustomerDto {
    /** 客户档案ID */
    @IsString()
    @IsNotEmpty({ message: '客户ID不能为空' })
    customer_id: string;

    /** 客户名称(可选) */
    @IsString()
    @MaxLength(100, { message: '客户名称长度不能超过100' })
    @IsOptional()
    customer_name?: string;

    /** 联系人(可选) */
    @IsString()
    @MaxLength(50, { message: '联系人长度不能超过50' })
    @IsOptional()
    contact_name?: string;

    /** 联系方式(可选) */
    @IsString()
    @MaxLength(20, { message: '联系方式长度不能超过20' })
    @IsOptional()
    contact_phone?: string;

    /** 客户地址(可选) */
    @IsString()
    @MaxLength(255, { message: '客户地址长度不能超过255' })
    @IsOptional()
    address?: string;

    /** 备注(可选) */
    @IsString()
    @MaxLength(500, { message: '备注长度不能超过500' })
    @IsOptional()
    remark?: string;
}

/**
 * 客户档案列表查询DTO(GET /customer/list,Query 参数)
 *
 * 默认只查正常状态(status=1);status=2 查停用列表(配合前端「显示已停用」开关恢复客户)
 */
export class ListCustomerDto extends PageDto {
    /** 状态:1-正常,2-停用(可选,不传查正常) */
    @Type(() => Number)
    @IsInt()
    @IsIn(COMMON_STATUS_VALUES, { message: '状态只能为1-正常,2-停用' })
    @IsOptional()
    status: number;

    /** 关键字,对客户名称/联系方式模糊匹配(可选) */
    @IsString()
    @MaxLength(100, { message: '关键字长度不能超过100' })
    @IsOptional()
    keyword: string;
}

/**
 * 客户档案ID请求DTO
 */
export class CustomerIdDto {
    /** 客户档案ID */
    @IsString()
    @IsNotEmpty({ message: '客户ID不能为空' })
    customer_id: string;
}

/**
 * 客户档案停用/启用请求DTO(POST /customer/updateStatus)
 *
 * 客户无物理删除,停用后不出现在新建报价单的客户下拉中;
 * 已引用该客户的历史报价单快照不受影响
 */
export class UpdateCustomerStatusDto {
    /** 客户档案ID */
    @IsString()
    @IsNotEmpty({ message: '客户ID不能为空' })
    customer_id: string;

    /** 目标状态:1-正常,2-停用 */
    @Type(() => Number)
    @IsInt()
    @IsIn(COMMON_STATUS_VALUES, { message: '状态只能为1-正常,2-停用' })
    status: number;
}
