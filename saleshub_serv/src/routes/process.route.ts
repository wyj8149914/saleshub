import { Router, Request, Response, NextFunction } from 'express';
import { plainToInstance } from 'class-transformer';
import { validationMiddleware } from '../middleware/paramsValidator';
import { asyncHandler } from '../middleware/errorHandler.middleware';
import {
    CreateProcessCategoryDto,
    CreateProcessDto,
    CreateProcessNodeDto,
    ListProcessCategoryDto,
    ListProcessDto,
    MoveProcessCategoryDto,
    MoveProcessNodeDto,
    ProcessCategoryIdDto,
    ProcessDetailDto,
    ProcessIdDto,
    ProcessNodeIdDto,
    UpdateProcessCategoryDto,
    UpdateProcessDto,
    UpdateProcessNodeDto,
} from '../dto/process.dto';
import { processCategoryService, processService } from '../service/process';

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

// ==================== 流程 ====================

/**
 * POST /create
 * 新建流程:仅管理员可操作,分类必填且须为正常状态分类
 * Body: process_name-流程名称(必填,≤100字), category_id-分类ID(必填), user_id-操作人(必填)
 */
router.post(
    '/create',
    validationMiddleware(CreateProcessDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as CreateProcessDto;
        const result = await processService.create(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * POST /update
 * 修改流程:仅管理员可操作,仅正常状态流程可修改,
 * 业务字段可选仅更新传入字段,更换分类时校验目标分类为正常状态
 * Body: process_id-流程ID(必填), process_name/category_id-可选, user_id-操作人(必填)
 */
router.post(
    '/update',
    validationMiddleware(UpdateProcessDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as UpdateProcessDto;
        const result = await processService.update(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * POST /delete
 * 停用流程(软删除):仅管理员可操作,停用后整体(含节点)不再展示,节点行数据不动
 * Body: process_id-流程ID(必填), user_id-操作人用户ID(必填)
 */
router.post(
    '/delete',
    validationMiddleware(ProcessIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as ProcessIdDto;
        const result = await processService.delete(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * POST /restore
 * 恢复已停用的流程:仅管理员可操作,已是正常状态时幂等成功
 * Body: process_id-流程ID(必填), user_id-操作人用户ID(必填)
 */
router.post(
    '/restore',
    validationMiddleware(ProcessIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as ProcessIdDto;
        const result = await processService.restore(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * GET /list
 * 分页查询流程列表:按创建时间倒序,支持分类筛选与名称模糊搜索。
 * 默认只查正常状态;管理员传 include_stopped=1 时含停用流程,
 * 普通用户传该参数会被静默忽略
 * Query: pageIndex/pageSize-分页(必填), category_id-分类(可选),
 *       keyword-名称模糊(可选), user_id-请求者(可选), include_stopped-1-含停用(可选)
 */
router.get(
    '/list',
    validationMiddleware(ListProcessDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = plainToInstance(ListProcessDto, req.query);
        const result = await processService.list(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * GET /detail
 * 流程详情:返回流程信息与节点列表(按排序号升序,仅正常节点),含分类名称
 * Query: process_id-流程ID(必填)
 */
router.get(
    '/detail',
    validationMiddleware(ProcessDetailDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = plainToInstance(ProcessDetailDto, req.query);
        const result = await processService.detail(dto);
        res.locals.datas = result;
        next();
    })
);

// ==================== 流程节点 ====================

/**
 * POST /node/create
 * 新增流程节点:仅管理员可操作,所属流程须为正常状态,
 * 新节点追加到流程末尾(排序号=当前最大排序号+1)
 * Body: process_id-流程ID(必填), node_name-节点名称(必填,≤100字),
 *       description-说明(可选,≤1000字), images-图片relation_id列表(可选,≤20张), user_id-操作人(必填)
 */
router.post(
    '/node/create',
    validationMiddleware(CreateProcessNodeDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as CreateProcessNodeDto;
        const result = await processService.createNode(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * POST /node/update
 * 修改流程节点:仅管理员可操作,业务字段可选仅更新传入字段,
 * description 传入空串表示清空说明,images 传入时整体替换
 * Body: node_id-节点ID(必填), node_name/description/images-可选, user_id-操作人(必填)
 */
router.post(
    '/node/update',
    validationMiddleware(UpdateProcessNodeDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as UpdateProcessNodeDto;
        const result = await processService.updateNode(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * POST /node/delete
 * 停用流程节点(软删除):仅管理员可操作,停用后排序号留空洞不重排
 * Body: node_id-节点ID(必填), user_id-操作人用户ID(必填)
 */
router.post(
    '/node/delete',
    validationMiddleware(ProcessNodeIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as ProcessNodeIdDto;
        const result = await processService.deleteNode(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * POST /node/move
 * 移动流程节点:仅管理员可操作,上移/下移与相邻的正常节点交换排序号,
 * 已在最前/最后时返回错误
 * Body: node_id-节点ID(必填), direction-1-上移/2-下移(必填), user_id-操作人(必填)
 */
router.post(
    '/node/move',
    validationMiddleware(MoveProcessNodeDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as MoveProcessNodeDto;
        const result = await processService.moveNode(dto);
        res.locals.datas = result;
        next();
    })
);

export default router;
