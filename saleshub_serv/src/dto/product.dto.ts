import { Type } from 'class-transformer';
import {
    IsNotEmpty,
    IsOptional,
    MaxLength,
    IsArray,
    IsInt,
    Min,
    ValidateNested,
    IsNumber,
} from 'class-validator';
import { PageDto } from './base.dto';

export class CreateProductDto {
    @IsNotEmpty({ message: '名称不能为空' })
    @MaxLength(100, { message: '名称长度不能超过100' })
    name: string;

    @IsOptional()
    @MaxLength(500, { message: '描述长度不能超过500' })
    description?: string;

    @IsOptional()
    @MaxLength(32, { message: '图片ID长度不能超过32' })
    image_id?: string;

    @IsOptional()
    @Type(() => Number)
    @IsNumber({}, { message: '价格必须是数字' })
    @Min(0, { message: '价格不能小于0' })
    price?: number;

    @IsOptional()
    @MaxLength(500, { message: '备注长度不能超过500' })
    remark?: string;

    @IsOptional()
    @MaxLength(40, { message: '产品型号长度不能超过40' })
    model?: string;
}

export class UpdateProductDto extends CreateProductDto {
    @IsNotEmpty({ message: '产品ID不能为空' })
    product_id: string;
}

export class ListProductDto extends PageDto {
    @IsOptional()
    name: string;

    @IsOptional()
    code: string;
}

export class ProductIdDto {
    @IsNotEmpty({ message: '产品ID不能为空' })
    product_id: string;
}

export class ProductItemEntryDto {
    @IsNotEmpty({ message: '零件ID不能为空' })
    item_id: string;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1, { message: '单台数量不能小于1' })
    quantity_per_product?: number;

    @IsNotEmpty({ message: '规格ID不能为空' })
    @MaxLength(32, { message: '规格ID长度不能超过32' })
    spec_id: string;

    @IsOptional()
    @MaxLength(500, { message: '备注长度不能超过500' })
    remark?: string;
}

export class SetProductItemsDto {
    @IsNotEmpty({ message: '产品ID不能为空' })
    product_id: string;

    @IsArray({ message: '零件列表必须是数组' })
    @IsNotEmpty({ message: '零件列表不能为空' })
    @ValidateNested({ each: true })
    @Type(() => ProductItemEntryDto)
    items: ProductItemEntryDto[];
}

export class ProductItemIdDto {
    @IsNotEmpty({ message: '产品ID不能为空' })
    product_id: string;
}

// ============ 模块管理 DTO ============

export class CreateModuleDto {
    @IsNotEmpty({ message: '产品ID不能为空' })
    product_id: string;

    @IsNotEmpty({ message: '模块名称不能为空' })
    @MaxLength(100, { message: '模块名称长度不能超过100' })
    name: string;

    @IsOptional()
    @MaxLength(50, { message: '模块编码长度不能超过50' })
    code?: string;

    @IsOptional()
    @Type(() => Number)
    @IsInt({ message: '排序号必须是整数' })
    sort_order?: number;

    @IsOptional()
    @MaxLength(500, { message: '备注长度不能超过500' })
    remark?: string;
}

export class UpdateModuleDto {
    @IsNotEmpty({ message: '模块ID不能为空' })
    module_id: string;

    @IsOptional()
    @MaxLength(100, { message: '模块名称长度不能超过100' })
    name?: string;

    @IsOptional()
    @MaxLength(50, { message: '模块编码长度不能超过50' })
    code?: string;

    @IsOptional()
    @Type(() => Number)
    @IsInt({ message: '排序号必须是整数' })
    sort_order?: number;

    @IsOptional()
    @MaxLength(500, { message: '备注长度不能超过500' })
    remark?: string;
}

export class ModuleIdDto {
    @IsNotEmpty({ message: '模块ID不能为空' })
    module_id: string;
}

export class ListModuleDto {
    @IsNotEmpty({ message: '产品ID不能为空' })
    product_id: string;
}

export class SetModuleItemsDto {
    @IsNotEmpty({ message: '模块ID不能为空' })
    module_id: string;

    @IsArray({ message: '零件列表必须是数组' })
    @IsNotEmpty({ message: '零件列表不能为空' })
    @ValidateNested({ each: true })
    @Type(() => ProductItemEntryDto)
    items: ProductItemEntryDto[];
}
