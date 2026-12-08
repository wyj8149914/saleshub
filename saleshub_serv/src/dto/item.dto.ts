import { Type } from 'class-transformer';
import {
    IsArray,
    IsIn,
    IsInt,
    IsNotEmpty,
    IsNumber,
    IsOptional,
    MaxLength,
    Min,
    ValidateNested,
} from 'class-validator';
import { PageDto } from './base.dto';
import { YES_NO_VALUES } from '../interfaces/common.enum';

export class ItemSpecDto {
    @IsNotEmpty({ message: '规格值不能为空' })
    @MaxLength(100, { message: '规格值长度不能超过100' })
    spec: string;

    @IsOptional()
    @Type(() => Number)
    @IsNumber({}, { message: '价格必须是数字' })
    @Min(0, { message: '价格不能小于0' })
    price?: number;

    @IsOptional()
    spec_id: string;
}

export class CreateInventoryItemDto {
    @IsNotEmpty({ message: '类型ID不能为空' })
    type_id: string;

    @IsNotEmpty({ message: '名称不能为空' })
    @MaxLength(100, { message: '名称长度不能超过100' })
    name: string;

    @IsOptional()
    @IsArray({ message: '规格必须是数组' })
    @ValidateNested({ each: true })
    @Type(() => ItemSpecDto)
    specs: ItemSpecDto[];

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(0, { message: '预警库存不能小于0' })
    warnStock: number;

    @IsOptional()
    @MaxLength(20, { message: '单位长度不能超过20' })
    unit?: string;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @IsIn(YES_NO_VALUES, { message: '是否定制必须是1-否,2-是' })
    is_custom?: number;

    @IsOptional()
    @MaxLength(32, { message: '图片ID长度不能超过32' })
    image_id?: string;

    @IsOptional()
    @MaxLength(500, { message: '备注长度不能超过500' })
    remark?: string;
}

export class UpdateInventoryItemDto extends CreateInventoryItemDto {
    @IsNotEmpty({ message: '零件ID不能为空' })
    item_id: string;
}

export class ListInventoryItemDto extends PageDto {
    @IsOptional()
    type_id?: string;

    @IsOptional()
    name: string;

    @IsOptional()
    spec_name: string;

    @IsOptional()
    code: string;

    @IsOptional()
    @Type(() => Number)
    @IsIn([1, 2], { message: '是否预警必须是1-正常,2-库存预警' })
    isWarning: number;

    @IsOptional()
    @Type(() => Number)
    @IsIn(YES_NO_VALUES, { message: '是否定制必须是1-否,2-是' })
    is_custom?: number;
}

export class ItemIdDto {
    @IsNotEmpty({ message: '零件ID不能为空' })
    item_id: string;
}
