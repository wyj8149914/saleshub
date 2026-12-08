import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { PageDto } from './base.dto';

/**
 * 登录日志列表查询DTO(GET /log/listLogin,Query 参数)
 */
export class ListLoginLogDto extends PageDto {
    /** 用户名,模糊匹配(可选) */
    @IsString()
    @MaxLength(50, { message: '用户名长度不能超过50' })
    @IsOptional()
    username: string;

    /** 登录结果:1-成功,2-失败(可选,不传则不过滤) */
    @Type(() => Number)
    @IsInt()
    @IsIn([1, 2], { message: '登录结果只能为1-成功或2-失败' })
    @IsOptional()
    result: number;

    /** 登录IP,模糊匹配(可选) */
    @IsString()
    @MaxLength(50, { message: 'IP长度不能超过50' })
    @IsOptional()
    ip: string;

    /** 登录时间起(含),格式 YYYY-MM-DD(可选) */
    @IsString()
    @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '登录时间起格式必须为YYYY-MM-DD' })
    @IsOptional()
    start_time: string;

    /** 登录时间止(含),格式 YYYY-MM-DD(可选) */
    @IsString()
    @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '登录时间止格式必须为YYYY-MM-DD' })
    @IsOptional()
    end_time: string;
}
