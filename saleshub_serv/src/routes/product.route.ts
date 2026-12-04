import { Router, Request, Response, NextFunction } from 'express';
import { plainToInstance } from 'class-transformer';
import { validationMiddleware } from '../middleware/paramsValidator';
import { asyncHandler } from '../middleware/errorHandler.middleware';
import {
    CreateProductDto,
    ProductIdDto,
    ListProductDto,
    UpdateProductDto,
    SetProductItemsDto,
    ProductItemIdDto,
    CreateModuleDto,
    UpdateModuleDto,
    ModuleIdDto,
    ListModuleDto,
    SetModuleItemsDto,
} from '../dto/product.dto';
import { productService } from '../service/inventory';

const router = Router();

// 查询产品
router.get(
    '/listProducts',
    validationMiddleware(ListProductDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(ListProductDto, req.query);
        const result = await productService.list(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 创建新产品
router.post(
    '/createProduct',
    validationMiddleware(CreateProductDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(CreateProductDto, req.body);
        const result = await productService.create(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 更新产品信息
router.post(
    '/updateProduct',
    validationMiddleware(UpdateProductDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(UpdateProductDto, req.body);
        const result = await productService.update(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 删除产品（软删除）
router.post(
    '/deleteProduct',
    validationMiddleware(ProductIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(ProductIdDto, req.body);
        const result = await productService.delete(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 设置产品零件(全量覆盖)
router.post(
    '/setProductItems',
    validationMiddleware(SetProductItemsDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(SetProductItemsDto, req.body);
        const result = await productService.setProductItems(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 查询产品的零件列表
router.get(
    '/listProductItems',
    validationMiddleware(ProductItemIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(ProductItemIdDto, req.query);
        const result = await productService.getProductItems(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 查询产品详情
router.get(
    '/productDetail',
    validationMiddleware(ProductIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(ProductIdDto, req.query);
        const result = await productService.getProductDetail(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// ============ 模块管理 ============

// 创建模块
router.post(
    '/createModule',
    validationMiddleware(CreateModuleDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(CreateModuleDto, req.body);
        const result = await productService.createModule(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 查询模块列表
router.get(
    '/listModule',
    validationMiddleware(ListModuleDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(ListModuleDto, req.query);
        const result = await productService.listModule(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 更新模块
router.post(
    '/updateModule',
    validationMiddleware(UpdateModuleDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(UpdateModuleDto, req.body);
        const result = await productService.updateModule(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 删除模块
router.post(
    '/deleteModule',
    validationMiddleware(ModuleIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(ModuleIdDto, req.body);
        const result = await productService.deleteModule(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 设置模块零件
router.post(
    '/setModuleItems',
    validationMiddleware(SetModuleItemsDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(SetModuleItemsDto, req.body);
        const result = await productService.setModuleItems(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 查询模块零件列表
router.get(
    '/listModuleItems',
    validationMiddleware(ModuleIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(ModuleIdDto, req.query);
        const result = await productService.getModuleItems(dtoObj);
        res.locals.datas = result;
        next();
    })
);

export default router;
