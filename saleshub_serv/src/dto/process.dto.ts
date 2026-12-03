import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { PageDto } from './base.dto';

/** 上移 */
export const NODE_MOVE_UP = 1;
/** 下移 */
export const NODE_MOVE_DOWN = 2;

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

/**
 * 创建流程请求DTO(POST /process/create)
 */
export class CreateProcessDto {
    /** 操作人用户ID(须为管理员) */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 流程名称 */
    @IsString()
    @IsNotEmpty({ message: '流程名称不能为空' })
    @MaxLength(100, { message: '流程名称长度不能超过100' })
    process_name: string;

    /** 流程分类ID(必填) */
    @IsString()
    @IsNotEmpty({ message: '流程分类不能为空' })
    category_id: string;
}

/**
 * 修改流程请求DTO(POST /process/update)
 *
 * 业务字段可选,仅更新传入字段
 */
export class UpdateProcessDto {
    /** 操作人用户ID(须为管理员) */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 流程ID */
    @IsString()
    @IsNotEmpty({ message: '流程ID不能为空' })
    process_id: string;

    /** 流程名称(可选) */
    @IsString()
    @MaxLength(100, { message: '流程名称长度不能超过100' })
    @IsOptional()
    process_name?: string;

    /** 流程分类ID(可选) */
    @IsString()
    @IsOptional()
    category_id?: string;
}

/**
 * 流程ID请求DTO(POST /process/delete)
 */
export class ProcessIdDto {
    /** 操作人用户ID(须为管理员) */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 流程ID */
    @IsString()
    @IsNotEmpty({ message: '流程ID不能为空' })
    process_id: string;
}

/**
 * 流程详情查询DTO(GET /process/detail,Query 参数)
 */
export class ProcessDetailDto {
    /** 流程ID */
    @IsString()
    @IsNotEmpty({ message: '流程ID不能为空' })
    process_id: string;
}

/**
 * 流程列表查询DTO(GET /process/list,Query 参数)
 *
 * 只查正常状态;管理员可传 include_stopped 查看停用流程
 */
export class ListProcessDto extends PageDto {
    /** 流程分类ID(可选,不传则不过滤) */
    @IsString()
    @IsOptional()
    category_id?: string;

    /** 关键字,对流程名称模糊匹配(可选) */
    @IsString()
    @MaxLength(100, { message: '关键字长度不能超过100' })
    @IsOptional()
    keyword?: string;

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
}

/**
 * 创建流程节点请求DTO(POST /process/node/create)
 *
 * 新节点追加到流程末尾(排序号=当前最大排序号+1)
 */
export class CreateProcessNodeDto {
    /** 操作人用户ID(须为管理员) */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 所属流程ID */
    @IsString()
    @IsNotEmpty({ message: '流程ID不能为空' })
    process_id: string;

    /** 节点名称 */
    @IsString()
    @IsNotEmpty({ message: '节点名称不能为空' })
    @MaxLength(100, { message: '节点名称长度不能超过100' })
    node_name: string;

    /** 节点说明文字(可选) */
    @IsString()
    @MaxLength(1000, { message: '节点说明长度不能超过1000' })
    @IsOptional()
    description?: string;

    /** 参考图片minio_file.relation_id(单张,可选) */
    @IsString()
    @IsOptional()
    image_id?: string;
}

/**
 * 修改流程节点请求DTO(POST /process/node/update)
 *
 * 业务字段可选,仅更新传入字段;description/image_id 传入空串表示清空
 */
export class UpdateProcessNodeDto {
    /** 操作人用户ID(须为管理员) */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 流程节点ID */
    @IsString()
    @IsNotEmpty({ message: '节点ID不能为空' })
    node_id: string;

    /** 节点名称(可选) */
    @IsString()
    @MaxLength(100, { message: '节点名称长度不能超过100' })
    @IsOptional()
    node_name?: string;

    /** 节点说明文字(可选,传入空串表示清空) */
    @IsString()
    @MaxLength(1000, { message: '节点说明长度不能超过1000' })
    @IsOptional()
    description?: string;

    /** 参考图片minio_file.relation_id(单张,可选,传入空串表示清空) */
    @IsString()
    @IsOptional()
    image_id?: string;
}

/**
 * 流程节点ID请求DTO(POST /process/node/delete)
 */
export class ProcessNodeIdDto {
    /** 操作人用户ID(须为管理员) */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 流程节点ID */
    @IsString()
    @IsNotEmpty({ message: '节点ID不能为空' })
    node_id: string;
}

/**
 * 流程节点移动请求DTO(POST /process/node/move)
 *
 * 上移/下移与相邻的正常节点交换排序号
 */
export class MoveProcessNodeDto {
    /** 操作人用户ID(须为管理员) */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 流程节点ID */
    @IsString()
    @IsNotEmpty({ message: '节点ID不能为空' })
    node_id: string;

    /** 移动方向:1-上移,2-下移 */
    @Type(() => Number)
    @IsInt()
    @IsIn([NODE_MOVE_UP, NODE_MOVE_DOWN], { message: '移动方向只能为1-上移,2-下移' })
    direction: number;
}
