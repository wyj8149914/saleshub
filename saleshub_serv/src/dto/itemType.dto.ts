import { Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsOptional, MaxLength } from 'class-validator';

export class CreateItemTypeDto {
    @IsOptional()
    parent_id?: string;

    @MaxLength(100, { message: '类型名称最多100个字符' })
    type_name: string;

    @IsOptional()
    @IsInt({ message: '排序号必须是整数' })
    sort_order?: number;

    @IsOptional()
    remark?: string;
}

export class UpdateItemTypeDto {
    @IsNotEmpty({ message: '类型ID不能为空' })
    type_id: string;

    @IsNotEmpty({ message: '类型名称不能为空' })
    type_name: string;

    @IsOptional()
    @Type(() => Number)
    @IsInt({ message: '排序号必须是整数' })
    sort_order?: number;

    @IsOptional()
    remark?: string;

    @IsOptional()
    parent_id?: string;
}

export class DeleteItemTypeDto {
    @IsNotEmpty({ message: '类型ID不能为空' })
    type_id: string;
}

export class ListItemTypeDto {
    @IsOptional()
    parent_id?: string;
}
