import { Router, Request, Response, NextFunction } from 'express';
import { plainToInstance } from 'class-transformer';
import { validationMiddleware } from '../middleware/paramsValidator';
import { asyncHandler } from '../middleware/errorHandler.middleware';
import { ListLoginLogDto } from '../dto/loginLog.dto';
import { logService } from '../service/log';

const router = Router();

/**
 * GET /listLogin
 * 分页查询登录日志:按登录时间降序
 * Query: pageIndex/pageSize-分页(必填), username-用户名(模糊), result-登录结果(1-成功/2-失败),
 *       ip-登录IP(模糊), start_time/end_time-登录时间区间(含当天,YYYY-MM-DD)
 */
router.get(
    '/listLogin',
    validationMiddleware(ListLoginLogDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = plainToInstance(ListLoginLogDto, req.query);
        const result = await logService.listLogin(dto);
        res.locals.datas = result;
        next();
    })
);

export default router;
