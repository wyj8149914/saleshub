import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { NODE_MOVE_DOWN, NODE_MOVE_UP } from './process.dto';

/** 分类类型:流程分类(流程预览用) */
export const CATEGORY_TYPE_PROCESS = 1;
/** 分类类型:经验分类(经验记录用) */
export const CATEGORY_TYPE_EXPERIENCE = 2;

/**
 * 创建流程分类请求DTO(POST /process/category/create)
 */
export class CreateProcessCategoryDto {
    /** 操作人用户ID(须为管理员) */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 分类名称,正常状态下同类型内唯一 */
    @IsString()
    @IsNotEmpty({ message: '分类名称不能为空' })
    @MaxLength(50, { message: '分类名称长度不能超过50' })
    category_name: string;

    /** 分类类型:1-流程分类(默认),2-经验分类 */
    @Type(() => Number)
    @IsInt()
    @IsIn([CATEGORY_TYPE_PROCESS, CATEGORY_TYPE_EXPERIENCE], {
        message: '分类类型只能为1-流程分类,2-经验分类',
    })
    @IsOptional()
    category_type?: number;
}

/**
 * 修改流程分类请求DTO(POST /process/category/update)
 */
export class UpdateProcessCategoryDto {
    /** 操作人用户ID(须为管理员) */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 流程分类ID */
    @IsString()
    @IsNotEmpty({ message: '分类ID不能为空' })
    category_id: string;

    /** 分类名称,正常状态下唯一 */
    @IsString()
    @IsNotEmpty({ message: '分类名称不能为空' })
    @MaxLength(50, { message: '分类名称长度不能超过50' })
    category_name: string;
}

/**
 * 流程分类ID请求DTO(POST /process/category/delete)
 */
export class ProcessCategoryIdDto {
    /** 操作人用户ID(须为管理员) */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 流程分类ID */
    @IsString()
    @IsNotEmpty({ message: '分类ID不能为空' })
    category_id: string;
}

/**
 * 流程分类移动请求DTO(POST /process/category/move)
 *
 * 上移/下移与相邻的同类型正常分类交换排序号,用于调整 tab 等展示顺序
 */
export class MoveProcessCategoryDto {
    /** 操作人用户ID(须为管理员) */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 流程分类ID */
    @IsString()
    @IsNotEmpty({ message: '分类ID不能为空' })
    category_id: string;

    /** 移动方向:1-上移,2-下移 */
    @Type(() => Number)
    @IsInt()
    @IsIn([NODE_MOVE_UP, NODE_MOVE_DOWN], { message: '移动方向只能为1-上移,2-下移' })
    direction: number;
}

/**
 * 流程分类列表查询DTO(GET /process/category/list,Query 参数)
 *
 * 不分页(分类数量少);默认只返回正常状态,管理员可传 include_stopped 查看停用分类
 */
export class ListProcessCategoryDto {
    /** 请求者用户ID(可选,传入 include_stopped 时用于管理员校验) */
    @IsString()
    @IsOptional()
    user_id?: string;

    /** 是否包含已停用:1-包含(仅管理员生效,普通用户仍只返回正常状态) */
    @Type(() => Number)
    @IsInt()
    @IsIn([1], { message: 'include_stopped只能为1' })
    @IsOptional()
    include_stopped?: number;

    /** 分类类型过滤:1-流程分类,2-经验分类(可选,不传则返回全部类型) */
    @Type(() => Number)
    @IsInt()
    @IsIn([CATEGORY_TYPE_PROCESS, CATEGORY_TYPE_EXPERIENCE], {
        message: '分类类型只能为1-流程分类,2-经验分类',
    })
    @IsOptional()
    category_type?: number;
}
