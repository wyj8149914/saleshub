import { Router, Request, Response, NextFunction } from 'express';
import { plainToInstance } from 'class-transformer';
import { validationMiddleware } from '../middleware/paramsValidator';
import { asyncHandler } from '../middleware/errorHandler.middleware';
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
import { stockService } from '../service/inventory';

const router = Router();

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

export default router;
