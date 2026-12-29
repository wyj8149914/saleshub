import { IsString, Matches } from 'class-validator';

/**
 * 数据看板统计查询DTO
 */
export class DashboardStatsDto {
    /** 统计起始日期(含当天),格式 YYYY-MM-DD */
    @IsString()
    @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '统计起始日期格式必须为YYYY-MM-DD' })
    start_date: string;

    /** 统计截止日期(含当天),格式 YYYY-MM-DD */
    @IsString()
    @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '统计截止日期格式必须为YYYY-MM-DD' })
    end_date: string;
}
