import { Router, Request, Response, NextFunction } from 'express';
import { plainToInstance } from 'class-transformer';
import { validationMiddleware } from '../middleware/paramsValidator';
import { asyncHandler } from '../middleware/errorHandler.middleware';
import {
    CreateProcessCategoryDto,
    ListProcessCategoryDto,
    MoveProcessCategoryDto,
    ProcessCategoryIdDto,
    UpdateProcessCategoryDto,
} from '../dto/processCategory.dto';
import { processCategoryService } from '../service/process';

const router = Router();

// ==================== 流程分类 ====================

/**
 * POST /category/create
 * 新建流程分类:仅管理员可操作,分类名在正常状态范围内唯一,重名返回错误
 * Body: category_name-分类名称(必填,≤50字), user_id-操作人用户ID(必填,须为管理员)
 */
router.post(
    '/category/create',
    validationMiddleware(CreateProcessCategoryDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        // validationMiddleware 已将校验通过的 DTO 回写到 req.body
        const dto = req.body as CreateProcessCategoryDto;
        const result = await processCategoryService.create(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * POST /category/update
 * 修改流程分类:仅管理员可操作,仅正常状态分类可修改,
 * 改名撞上其他正常分类时返回错误
 * Body: category_id-分类ID(必填), category_name-分类名称(必填,≤50字), user_id-操作人(必填)
 */
router.post(
    '/category/update',
    validationMiddleware(UpdateProcessCategoryDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as UpdateProcessCategoryDto;
        const result = await processCategoryService.update(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * POST /category/delete
 * 停用流程分类(软删除):仅管理员可操作,分类下存在正常状态流程时阻止停用
 * Body: category_id-分类ID(必填), user_id-操作人用户ID(必填)
 */
router.post(
    '/category/delete',
    validationMiddleware(ProcessCategoryIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as ProcessCategoryIdDto;
        const result = await processCategoryService.delete(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * POST /category/restore
 * 恢复已停用的流程分类:仅管理员可操作,已是正常状态时幂等成功
 * Body: category_id-分类ID(必填), user_id-操作人用户ID(必填)
 */
router.post(
    '/category/restore',
    validationMiddleware(ProcessCategoryIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as ProcessCategoryIdDto;
        const result = await processCategoryService.restore(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * POST /category/move
 * 移动流程分类:仅管理员可操作,上移/下移与相邻的同类型正常分类交换排序号,
 * 已在最前/最后时返回错误;用于调整 tab 等展示顺序
 * Body: category_id-分类ID(必填), direction-1-上移/2-下移(必填), user_id-操作人(必填)
 */
router.post(
    '/category/move',
    validationMiddleware(MoveProcessCategoryDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as MoveProcessCategoryDto;
        const result = await processCategoryService.move(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * GET /category/list
 * 查询流程分类列表:不分页(分类数量少),按排序号升序(同排序号按创建时间倒序)。
 * 默认只返回正常状态;管理员传 include_stopped=1 时返回含停用的全部分类,
 * 普通用户传该参数会被静默忽略
 * Query: user_id-请求者用户ID(可选), include_stopped-1-包含已停用(可选)
 */
router.get(
    '/category/list',
    validationMiddleware(ListProcessCategoryDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = plainToInstance(ListProcessCategoryDto, req.query);
        const result = await processCategoryService.list(dto);
        res.locals.datas = result;
        next();
    })
);

export default router;
