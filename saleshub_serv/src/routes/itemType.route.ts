import { Router, Request, Response, NextFunction } from 'express';
import { plainToInstance } from 'class-transformer';
import { validationMiddleware } from '../middleware/paramsValidator';
import { asyncHandler } from '../middleware/errorHandler.middleware';
import {
    CreateItemTypeDto,
    UpdateItemTypeDto,
    DeleteItemTypeDto,
    ListItemTypeDto,
} from '../dto/itemType.dto';
import { itemTypeService } from '../service/inventory';

const router = Router();

// ============ 类型管理 ============

// 查询类型列表
router.get(
    '/listItemTypes',
    validationMiddleware(ListItemTypeDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(ListItemTypeDto, req.query);
        const result = await itemTypeService.list(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 创建类型
router.post(
    '/createItemType',
    validationMiddleware(CreateItemTypeDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(CreateItemTypeDto, req.body);
        const result = await itemTypeService.create(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 更新类型
router.post(
    '/updateItemType',
    validationMiddleware(UpdateItemTypeDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(UpdateItemTypeDto, req.body);
        const result = await itemTypeService.update(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 删除类型
router.post(
    '/deleteItemType',
    validationMiddleware(DeleteItemTypeDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(DeleteItemTypeDto, req.body);
        const result = await itemTypeService.delete(dtoObj);
        res.locals.datas = result;
        next();
    })
);

export default router;
