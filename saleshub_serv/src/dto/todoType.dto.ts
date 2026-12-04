import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * 创建待办类型请求DTO(POST /todo/type/create)
 */
export class CreateTodoTypeDto {
    /** 创建人用户ID */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 类型名称,全局唯一 */
    @IsString()
    @IsNotEmpty({ message: '类型名称不能为空' })
    @MaxLength(50, { message: '类型名称长度不能超过50' })
    type_name: string;
}

/**
 * 待办类型列表查询DTO(GET /todo/type/list)
 */
export class ListTodoTypeDto {
    /** 关键字,对类型名称模糊匹配(可选) */
    @IsString()
    @MaxLength(50, { message: '关键字长度不能超过50' })
    @IsOptional()
    keyword?: string;
}

/**
 * 待办类型ID请求DTO(POST /todo/type/delete)
 */
export class TodoTypeIdDto {
    /** 待办类型ID */
    @IsString()
    @IsNotEmpty({ message: '类型ID不能为空' })
    type_id: string;
}
