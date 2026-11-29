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
import {
    StockInDto,
    StockInBatchDto,
    StockOutDto,
    StockOutBatchDto,
    StockOutByProductDto,
    StockCheckDto,
    ListStockHistoryDto,
    ListStockInRecordsDto,
    ListStockOutRecordsDto,
    ListStockCheckRecordsDto,
    StockCheckBatchDto,
    RevertStockInDto,
    RevertStockOutDto,
    UpdateStockInDto,
    UpdateStockOutDto,
} from '../dto/stock.dto';
import {
    CreateItemTypeDto,
    UpdateItemTypeDto,
    DeleteItemTypeDto,
    ListItemTypeDto,
} from '../dto/item.dto';
import {
    CreateWarehouseDto,
    UpdateWarehouseDto,
    DeleteWarehouseDto,
    ListWarehouseDto,
    AssignSpecWarehouseDto,
    ListSpecWarehouseStockDto,
} from '../dto/warehouse.dto';
import {
    productService,
    inventoryItemService,
    stockService,
    itemTypeService,
    warehouseService,
} from '../service/inventory';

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

// 入库操作(单条)
router.post(
    '/stockIn',
    validationMiddleware(StockInDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(StockInDto, req.body);
        const result = await stockService.stockIn(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 按零件批量入库(同一 record_no)
router.post(
    '/stockInBatch',
    validationMiddleware(StockInBatchDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(StockInBatchDto, req.body);
        const result = await stockService.stockInBatch(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 出库操作(单条)
router.post(
    '/stockOut',
    validationMiddleware(StockOutDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(StockOutDto, req.body);
        const result = await stockService.stockOut(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 按零件批量出库(同一 record_no)
router.post(
    '/stockOutBatch',
    validationMiddleware(StockOutBatchDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(StockOutBatchDto, req.body);
        const result = await stockService.stockOutBatch(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 按产品出库(按 BOM 扣减,同一 record_no)
router.post(
    '/stockOutByProduct',
    validationMiddleware(StockOutByProductDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(StockOutByProductDto, req.body);
        const result = await stockService.stockOutByProduct(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 查询零件历史记录
router.get(
    '/stockHistoryList',
    validationMiddleware(ListStockHistoryDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(ListStockHistoryDto, req.query);
        const result = await stockService.listHistory(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 查询入库记录列表
router.get(
    '/stockInList',
    validationMiddleware(ListStockInRecordsDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(ListStockInRecordsDto, req.query);
        const result = await stockService.listStockInRecords(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 查询出库记录列表
router.get(
    '/stockOutList',
    validationMiddleware(ListStockOutRecordsDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(ListStockOutRecordsDto, req.query);
        const result = await stockService.listStockOutRecords(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 查询盘点记录列表
router.get(
    '/stockCheckList',
    validationMiddleware(ListStockCheckRecordsDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(ListStockCheckRecordsDto, req.query);
        const result = await stockService.listStockCheckRecords(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 库存盘点
router.post(
    '/stockCheck',
    validationMiddleware(StockCheckDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(StockCheckDto, req.body);
        const result = await stockService.stockCheck(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 批量盘点
router.post(
    '/stockCheckBatch',
    validationMiddleware(StockCheckBatchDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(StockCheckBatchDto, req.body);
        const result = await stockService.stockCheckBatch(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 编辑入库记录(仅日期/照片/备注)
router.post(
    '/updateStockIn',
    validationMiddleware(UpdateStockInDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(UpdateStockInDto, req.body);
        const result = await stockService.updateStockIn(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 编辑出库记录(仅日期/备注)
router.post(
    '/updateStockOut',
    validationMiddleware(UpdateStockOutDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(UpdateStockOutDto, req.body);
        const result = await stockService.updateStockOut(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 撤销入库
router.post(
    '/revertStockIn',
    validationMiddleware(RevertStockInDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(RevertStockInDto, req.body);
        const result = await stockService.revertStockIn(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 撤销出库
router.post(
    '/revertStockOut',
    validationMiddleware(RevertStockOutDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(RevertStockOutDto, req.body);
        const result = await stockService.revertStockOut(dtoObj);
        res.locals.datas = result;
        next();
    })
);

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

// ============ 仓库管理 ============

// 查询仓库列表
router.get(
    '/listWarehouses',
    validationMiddleware(ListWarehouseDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(ListWarehouseDto, req.query);
        const result = await warehouseService.list(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 创建仓库
router.post(
    '/createWarehouse',
    validationMiddleware(CreateWarehouseDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(CreateWarehouseDto, req.body);
        const result = await warehouseService.create(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 更新仓库
router.post(
    '/updateWarehouse',
    validationMiddleware(UpdateWarehouseDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(UpdateWarehouseDto, req.body);
        const result = await warehouseService.update(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 删除仓库
router.post(
    '/deleteWarehouse',
    validationMiddleware(DeleteWarehouseDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(DeleteWarehouseDto, req.body);
        const result = await warehouseService.delete(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 分配零件仓库
router.post(
    '/assignSpecWarehouse',
    validationMiddleware(AssignSpecWarehouseDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(AssignSpecWarehouseDto, req.body);
        const result = await warehouseService.assignSpecWarehouse(dtoObj);
        res.locals.datas = result;
        next();
    })
);

// 查询规格库存明细
router.get(
    '/listSpecWarehouseStock',
    validationMiddleware(ListSpecWarehouseStockDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dtoObj = plainToInstance(ListSpecWarehouseStockDto, req.query);
        const result = await warehouseService.listSpecWarehouseStock(dtoObj);
        res.locals.datas = result;
        next();
    })
);

export default router;
