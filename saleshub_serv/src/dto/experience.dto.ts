import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { PageDto } from './base.dto';

/**
 * 创建经验记录请求DTO(POST /experience/create)
 *
 * 记录人取 user_id(当前登录用户),记录时间取创建时间;所有人可操作
 */
export class CreateExperienceDto {
    /** 记录人用户ID(当前登录用户) */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 经验分类ID(必须是 category_type=2 的正常状态分类) */
    @IsString()
    @IsNotEmpty({ message: '经验分类不能为空' })
    category_id: string;

    /** 描述信息 */
    @IsString()
    @IsNotEmpty({ message: '描述信息不能为空' })
    @MaxLength(1000, { message: '描述信息长度不能超过1000' })
    description: string;

    /** 现场图片minio_file.relation_id(单张,可选) */
    @IsString()
    @IsOptional()
    image_id?: string;
}

/**
 * 修改经验记录请求DTO(POST /experience/update)
 *
 * 业务字段可选,仅更新传入字段;image_id 传入空串表示清空;所有人可操作
 */
export class UpdateExperienceDto {
    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 经验记录ID */
    @IsString()
    @IsNotEmpty({ message: '经验记录ID不能为空' })
    experience_id: string;

    /** 经验分类ID(可选,更换时须为正常状态经验分类) */
    @IsString()
    @IsOptional()
    category_id?: string;

    /** 描述信息(可选) */
    @IsString()
    @MaxLength(1000, { message: '描述信息长度不能超过1000' })
    @IsOptional()
    description?: string;

    /** 现场图片minio_file.relation_id(单张,可选,传入空串表示清空) */
    @IsString()
    @IsOptional()
    image_id?: string;
}

/**
 * 经验记录ID请求DTO(POST /experience/delete)
 */
export class ExperienceIdDto {
    /** 操作人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 经验记录ID */
    @IsString()
    @IsNotEmpty({ message: '经验记录ID不能为空' })
    experience_id: string;
}

/**
 * 经验记录列表查询DTO(GET /experience/list,Query 参数)
 *
 * 只查正常状态;支持分类筛选与描述关键字模糊搜索
 */
export class ListExperienceDto extends PageDto {
    /** 经验分类ID(可选,不传则不过滤) */
    @IsString()
    @IsOptional()
    category_id?: string;

    /** 关键字,对描述信息模糊匹配(可选) */
    @IsString()
    @MaxLength(100, { message: '关键字长度不能超过100' })
    @IsOptional()
    keyword?: string;
}
