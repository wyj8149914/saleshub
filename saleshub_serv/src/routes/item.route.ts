import { Router, Request, Response, NextFunction } from 'express';
import { plainToInstance } from 'class-transformer';
import { validationMiddleware } from '../middleware/paramsValidator';
import { asyncHandler } from '../middleware/errorHandler.middleware';
import {
    CreateInventoryItemDto,
    ItemIdDto,
    ListInventoryItemDto,
    UpdateInventoryItemDto,
} from '../dto/item.dto';
import { inventoryItemService } from '../service/inventory';

const router = Router();

// 查询零件
router.get(
    '/listItems',
    validationMiddleware(ListInventoryItemDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(ListInventoryItemDto, req.query);
        const result = await inventoryItemService.list(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 创建新零件
router.post(
    '/createItem',
    validationMiddleware(CreateInventoryItemDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(CreateInventoryItemDto, req.body);
        const result = await inventoryItemService.create(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 更新零件信息
router.post(
    '/updateItem',
    validationMiddleware(UpdateInventoryItemDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(UpdateInventoryItemDto, req.body);
        const result = await inventoryItemService.update(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 删除零件（软删除）
router.post(
    '/deleteItem',
    validationMiddleware(ItemIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(ItemIdDto, req.body);
        const result = await inventoryItemService.delete(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 查询零件规格分配库存（懒加载）
router.get(
    '/listItemSpecAllocations',
    validationMiddleware(ItemIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(ItemIdDto, req.query);
        const result = await inventoryItemService.listSpecAllocations(dtoObj);
        res.locals.datas = result;
        next();
    })
);

export default router;
