import { Router, Request, Response, NextFunction } from 'express';
import { plainToInstance } from 'class-transformer';
import { validationMiddleware } from '../middleware/paramsValidator';
import { asyncHandler } from '../middleware/errorHandler.middleware';
import { DashboardStatsDto } from '../dto/stats.dto';
import { dashboardStatsService } from '../service/stats';

const router = Router();

/**
 * GET /dashboard
 * 数据看板统计:一次返回发票(进销项汇总+进项用途拆分)、支出费用单(合计+分类拆分)、
 * 销售订单(金额/已收款/未收款/数量)与四条时间趋势序列(收入/支出/进项/销项),
 * 趋势分组粒度由服务端按区间跨度自适应(约2个月内按天,更长按月)
 * Query: start_date-统计起始日期(必填,含当天,YYYY-MM-DD),
 *        end_date-统计截止日期(必填,含当天,YYYY-MM-DD)
 */
router.get(
    '/dashboard',
    validationMiddleware(DashboardStatsDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = plainToInstance(DashboardStatsDto, req.query);
        const result = await dashboardStatsService.getDashboardStats(dto);
        res.locals.datas = result;
        next();
    })
);

export default router;
