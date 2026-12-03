import { Router, Request, Response, NextFunction } from 'express';
import { plainToInstance } from 'class-transformer';
import { validationMiddleware } from '../middleware/paramsValidator';
import { asyncHandler } from '../middleware/errorHandler.middleware';
import {
    CreateExperienceDto,
    ExperienceIdDto,
    ListExperienceDto,
    UpdateExperienceDto,
} from '../dto/experience.dto';
import { experienceService } from '../service/process';

const router = Router();

/**
 * POST /create
 * 新建经验记录:所有人可操作,分类必须是正常状态经验分类;
 * 记录人取 user_id,记录时间取创建时间
 * Body: category_id-经验分类ID(必填), description-描述(必填,≤1000字),
 *       image_id-图片relation_id(可选,单张), user_id-记录人用户ID(必填)
 */
router.post(
    '/create',
    validationMiddleware(CreateExperienceDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        // validationMiddleware 已将校验通过的 DTO 回写到 req.body
        const dto = req.body as CreateExperienceDto;
        const result = await experienceService.create(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * POST /update
 * 修改经验记录:所有人可操作,仅正常状态记录可修改,业务字段可选仅更新传入字段,
 * image_id 传入空串表示清空图片,更换分类时校验目标分类为正常状态经验分类
 * Body: experience_id-记录ID(必填), category_id/description/image_id-可选, user_id-操作人(必填)
 */
router.post(
    '/update',
    validationMiddleware(UpdateExperienceDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as UpdateExperienceDto;
        const result = await experienceService.update(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * POST /delete
 * 删除经验记录(软删除):所有人可操作,删除后列表不再展示
 * Body: experience_id-记录ID(必填), user_id-操作人用户ID(必填)
 */
router.post(
    '/delete',
    validationMiddleware(ExperienceIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as ExperienceIdDto;
        const result = await experienceService.delete(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * GET /list
 * 分页查询经验记录列表:只查正常状态,按创建时间(记录时间)倒序,
 * 支持分类筛选与描述关键字模糊搜索,返回分类名/图片预览URL/记录人姓名
 * Query: pageIndex/pageSize-分页(必填), category_id-分类(可选), keyword-描述模糊(可选)
 */
router.get(
    '/list',
    validationMiddleware(ListExperienceDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = plainToInstance(ListExperienceDto, req.query);
        const result = await experienceService.list(dto);
        res.locals.datas = result;
        next();
    })
);

export default router;
