import { Router, Request, Response, NextFunction } from 'express';
import { plainToInstance } from 'class-transformer';
import { validationMiddleware } from '../middleware/paramsValidator';
import { asyncHandler } from '../middleware/errorHandler.middleware';
import {
    CreateRecurringTodoDto,
    ListRecurringTodoDto,
    RecurringIdDto,
    SetRecurringStatusDto,
    UpdateRecurringTodoDto,
} from '../dto/recurringTodo.dto';
import { recurringTodoService } from '../service/todo';

const router = Router();

// ==================== 周期待办模板(仅管理员) ====================

/**
 * POST /create
 * 新建周期待办模板:仅管理员;创建成功后立即生成当前周期首条实例,
 * 下次生成日期初始化为下一周期首日
 * Body: title-事项名称(必填), type_id-待办类型(必填), cycle_type-周期1~4(必填),
 *       executor_ids-执行人ID列表(必填,至少1个), priority/remark-可选, user_id-操作人(必填)
 */
router.post(
    '/create',
    validationMiddleware(CreateRecurringTodoDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        // validationMiddleware 已将校验通过的 DTO 回写到 req.body
        const dto = req.body as CreateRecurringTodoDto;
        const result = await recurringTodoService.create(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * POST /update
 * 修改周期待办模板:仅管理员;仅正常状态模板可修改;
 * 变更从下一个周期生效,已生成实例不动;
 * 仅当周期类型被修改时,下次生成日期按新周期重算;
 * executor_ids 传入时整体替换执行人
 * Body: recurring_id-模板ID(必填), 其余字段见 DTO(均可选), user_id-操作人(必填)
 */
router.post(
    '/update',
    validationMiddleware(UpdateRecurringTodoDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as UpdateRecurringTodoDto;
        const result = await recurringTodoService.update(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * GET /list
 * 分页查询周期待办模板列表:仅管理员;只查正常状态(含启用与停用)
 * Query: pageIndex/pageSize-分页(必填), user_id-操作人(必填),
 *       cycle_type-周期, type_id-类型, is_enabled-启用状态, keyword-关键字(名称模糊)
 */
router.get(
    '/list',
    validationMiddleware(ListRecurringTodoDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = plainToInstance(ListRecurringTodoDto, req.query);
        const result = await recurringTodoService.list(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * GET /detail
 * 周期待办模板详情:仅管理员;返回全部字段、执行人列表、已生成实例列表与实例总数
 * Query: user_id-操作人(必填), recurring_id-模板ID(必填)
 */
router.get(
    '/detail',
    validationMiddleware(RecurringIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = plainToInstance(RecurringIdDto, req.query);
        const result = await recurringTodoService.detail(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * POST /setEnabled
 * 周期待办模板启用状态变更:仅管理员;停用暂停生成可恢复;
 * 启用后若下次生成日期已过,下一次扫描自动补上当前周期实例
 * Body: recurring_id-模板ID(必填), is_enabled-1-启用/2-停用(必填), user_id-操作人(必填)
 */
router.post(
    '/setEnabled',
    validationMiddleware(SetRecurringStatusDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as SetRecurringStatusDto;
        const result = await recurringTodoService.setEnabled(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * POST /delete
 * 删除周期待办模板(软删除):仅管理员;停止未来生成,已生成的历史实例保留
 * Body: recurring_id-模板ID(必填), user_id-操作人(必填)
 */
router.post(
    '/delete',
    validationMiddleware(RecurringIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as RecurringIdDto;
        const result = await recurringTodoService.delete(dto);
        res.locals.datas = result;
        next();
    })
);

export default router;
