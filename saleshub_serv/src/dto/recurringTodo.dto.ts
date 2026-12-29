import { Type } from 'class-transformer';
import {
    ArrayMaxSize,
    ArrayMinSize,
    IsArray,
    IsIn,
    IsInt,
    IsNotEmpty,
    IsOptional,
    IsString,
    MaxLength,
} from 'class-validator';
import { PageDto } from './base.dto';
import { TODO_PRIORITY_VALUES } from '../interfaces/todo.enum';
import { COMMON_STATUS_VALUES } from '../interfaces/common.enum';
import { RECURRING_CYCLE_TYPE_VALUES } from '../interfaces/recurringTodo.enum';

/** 周期:1-每周,2-每月,3-每季,4-每年 */

/**
 * 创建周期待办模板请求DTO(POST /recurringTodo/create)
 *
 * 仅管理员;创建成功后立即生成当前周期的首条待办实例,
 * 下次生成日期初始化为下一周期首日;执行人多选,生成实例时照抄
 */
export class CreateRecurringTodoDto {
    /** 事项名称(生成实例标题的主体,标题=周期标识+事项名称) */
    @IsString()
    @IsNotEmpty({ message: '事项名称不能为空' })
    @MaxLength(100, { message: '事项名称长度不能超过100' })
    title: string;

    /** 待办类型ID(必填) */
    @IsString()
    @IsNotEmpty({ message: '待办类型不能为空' })
    type_id: string;

    /** 生成周期:1-每周,2-每月,3-每季,4-每年 */
    @Type(() => Number)
    @IsInt()
    @IsIn(RECURRING_CYCLE_TYPE_VALUES, {
        message: '周期只能为1-每周,2-每月,3-每季,4-每年',
    })
    cycle_type: number;

    /** 重要程度(可选,默认4-不重要不紧急),生成实例照抄 */
    @Type(() => Number)
    @IsInt()
    @IsIn(TODO_PRIORITY_VALUES, {
        message: '重要程度只能为1-重要紧急,2-重要不紧急,3-不重要紧急,4-不重要不紧急',
    })
    @IsOptional()
    priority?: number;

    /** 执行人用户ID列表(至少1个),生成实例时照抄 */
    @IsArray()
    @ArrayMinSize(1, { message: '执行人至少选择1个' })
    @ArrayMaxSize(20, { message: '执行人最多选择20个' })
    @IsString({ each: true, message: '执行人ID必须是字符串' })
    executor_ids: string[];

    /** 备注(可选,选填,生成实例照抄) */
    @IsString()
    @MaxLength(500, { message: '备注长度不能超过500' })
    @IsOptional()
    remark?: string;

    /** 操作人用户ID(管理员校验与操作日志用) */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;
}

/**
 * 修改周期待办模板请求DTO(POST /recurringTodo/update)
 *
 * 仅管理员;全部业务字段可选,仅更新传入字段;
 * 变更从下一个周期生效,已生成实例不动;
 * 仅当周期类型被修改时,下次生成日期按新周期重算为下一周期首日
 */
export class UpdateRecurringTodoDto {
    /** 周期模板ID */
    @IsString()
    @IsNotEmpty({ message: '模板ID不能为空' })
    recurring_id: string;

    /** 事项名称(可选) */
    @IsString()
    @MaxLength(100, { message: '事项名称长度不能超过100' })
    @IsOptional()
    title?: string;

    /** 待办类型ID(可选) */
    @IsString()
    @IsOptional()
    type_id?: string;

    /** 生成周期(可选;修改时下次生成日期按新周期重算) */
    @Type(() => Number)
    @IsInt()
    @IsIn(RECURRING_CYCLE_TYPE_VALUES, {
        message: '周期只能为1-每周,2-每月,3-每季,4-每年',
    })
    @IsOptional()
    cycle_type?: number;

    /** 重要程度(可选) */
    @Type(() => Number)
    @IsInt()
    @IsIn(TODO_PRIORITY_VALUES, {
        message: '重要程度只能为1-重要紧急,2-重要不紧急,3-不重要紧急,4-不重要不紧急',
    })
    @IsOptional()
    priority?: number;

    /** 执行人用户ID列表(可选,传入时整体替换,至少1个) */
    @IsArray()
    @ArrayMinSize(1, { message: '执行人至少选择1个' })
    @ArrayMaxSize(20, { message: '执行人最多选择20个' })
    @IsString({ each: true, message: '执行人ID必须是字符串' })
    @IsOptional()
    executor_ids?: string[];

    /** 备注(可选) */
    @IsString()
    @MaxLength(500, { message: '备注长度不能超过500' })
    @IsOptional()
    remark?: string;

    /** 操作人用户ID(管理员校验与操作日志用) */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;
}

/**
 * 周期待办模板列表查询DTO(GET /recurringTodo/list,Query 参数)
 *
 * 仅管理员;只查正常状态(status=1,含启用与停用),筛选条件均可选
 */
export class ListRecurringTodoDto extends PageDto {
    /** 操作人用户ID(管理员校验用) */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 生成周期(可选,不传则不过滤) */
    @Type(() => Number)
    @IsInt()
    @IsIn(RECURRING_CYCLE_TYPE_VALUES, {
        message: '周期只能为1-每周,2-每月,3-每季,4-每年',
    })
    @IsOptional()
    cycle_type?: number;

    /** 待办类型ID(可选,不传则不过滤) */
    @IsString()
    @IsOptional()
    type_id?: string;

    /** 是否启用:1-启用,2-停用(可选,不传则不过滤) */
    @Type(() => Number)
    @IsInt()
    @IsIn(COMMON_STATUS_VALUES, { message: '启用状态只能为1-启用,2-停用' })
    @IsOptional()
    is_enabled?: number;

    /** 关键字,对事项名称模糊匹配(可选) */
    @IsString()
    @MaxLength(100, { message: '关键字长度不能超过100' })
    @IsOptional()
    keyword?: string;
}

/**
 * 周期模板ID请求DTO(GET /recurringTodo/detail、POST /recurringTodo/delete)
 *
 * 删除为软删除,停止未来生成,已生成的历史实例保留
 */
export class RecurringIdDto {
    /** 操作人用户ID(管理员校验用) */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 周期模板ID */
    @IsString()
    @IsNotEmpty({ message: '模板ID不能为空' })
    recurring_id: string;
}

/**
 * 周期待办模板启用状态变更请求DTO(POST /recurringTodo/setEnabled)
 *
 * 仅管理员;停用暂停生成可恢复,启用后若下次生成日期已过,
 * 下一次扫描会自动补上当前周期实例
 */
export class SetRecurringStatusDto {
    /** 操作人用户ID(管理员校验用) */
    @IsString()
    @IsNotEmpty({ message: '用户ID不能为空' })
    user_id: string;

    /** 周期模板ID */
    @IsString()
    @IsNotEmpty({ message: '模板ID不能为空' })
    recurring_id: string;

    /** 是否启用:1-启用,2-停用 */
    @Type(() => Number)
    @IsInt()
    @IsIn(COMMON_STATUS_VALUES, { message: '启用状态只能为1-启用,2-停用' })
    is_enabled: number;
}
