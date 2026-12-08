import { Router, Request, Response, NextFunction } from 'express';
import { plainToInstance } from 'class-transformer';
import { validationMiddleware } from '../middleware/paramsValidator';
import { asyncHandler } from '../middleware/errorHandler.middleware';
import { CreateTodoTypeDto, ListTodoTypeDto, TodoTypeIdDto } from '../dto/todoType.dto';
import { todoTypeService } from '../service/todo';

const router = Router();

// ==================== 待办类型 ====================

/**
 * POST /type/create
 * 新建待办类型:类型名全局唯一,重名返回错误
 * Body: type_name-类型名称(必填), user_id-创建人(必填)
 */
router.post(
    '/type/create',
    validationMiddleware(CreateTodoTypeDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as CreateTodoTypeDto;
        const result = await todoTypeService.create(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * GET /type/list
 * 查询待办类型列表:只查正常状态,不分页(类型数量少)
 * Query: user_id-创建人(可选), keyword-类型名称模糊(可选)
 */
router.get(
    '/type/list',
    validationMiddleware(ListTodoTypeDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = plainToInstance(ListTodoTypeDto, req.query);
        const result = await todoTypeService.list(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * POST /type/delete
 * 删除待办类型(软删除):type status 置为2,不再出现在列表中
 * Body: type_id-类型ID(必填)
 */
router.post(
    '/type/delete',
    validationMiddleware(TodoTypeIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as TodoTypeIdDto;
        const result = await todoTypeService.delete(dto);
        res.locals.datas = result;
        next();
    })
);

export default router;
