import { Router, Request, Response, NextFunction } from 'express';
import { plainToInstance } from 'class-transformer';
import { validationMiddleware } from '../middleware/paramsValidator';
import { asyncHandler } from '../middleware/errorHandler.middleware';
import {
    CreateQuotationDto,
    ListQuotationDto,
    QuoteIdDto,
    UpdateQuotationDto,
    UpdateQuoteBizStatusDto,
} from '../dto/quotation.dto';
import { quotationService } from '../service/sale';

const router = Router();

/**
 * POST /create
 * 新建报价单:编号 BJ+8位日期+3位当日递增 由服务端生成,客户信息从档案带出快照,
 * 行金额与总金额服务端自动计算,业务状态初始为 1-已报价
 * Body: user_id-创建人(必填), customer_id-客户档案ID(必填), quote_date-报价日期YYYY-MM-DD(必填),
 *       delivery_note-相关说明/货期(可选), invoice_note-开票说明(可选), valid_days-有效期天数(可选,默认15),
 *       items-报价明细数组(必填,至少一行:product_name必填,spec1/spec2/unit/remark可选,quantity正整数,price≥0)
 */
router.post(
    '/create',
    validationMiddleware(CreateQuotationDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        // validationMiddleware 已将校验通过的 DTO 回写到 req.body
        const dto = req.body as CreateQuotationDto;
        const result = await quotationService.create(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * POST /update
 * 修改报价单:仅正常状态可修改;已成交报价单锁定明细/客户/报价日期(说明类字段可改);
 * items 传入时整单替换明细并重算总金额;换客户时重新带出快照
 * Body: user_id-操作人(必填), quote_id-报价单ID(必填), 其余字段见 DTO(均可选)
 */
router.post(
    '/update',
    validationMiddleware(UpdateQuotationDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as UpdateQuotationDto;
        const result = await quotationService.update(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * GET /list
 * 分页查询报价单列表:只查正常状态
 * Query: pageIndex/pageSize-分页(必填), biz_status-业务状态1已报价/2成交/3未成交(可选),
 *       keyword-关键字(编号/客户名称模糊,可选)
 */
router.get(
    '/list',
    validationMiddleware(ListQuotationDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = plainToInstance(ListQuotationDto, req.query);
        const result = await quotationService.list(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * GET /detail
 * 报价单详情:返回主表全部业务字段及正常明细行(按排序号升序)
 * Query: quote_id-报价单ID(必填)
 */
router.get(
    '/detail',
    validationMiddleware(QuoteIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = plainToInstance(QuoteIdDto, req.query);
        const result = await quotationService.detail(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * POST /delete
 * 删除报价单(软删除):status 置为2(停用);已成交报价单删除后其生成的销售订单保留
 * Body: quote_id-报价单ID(必填)
 */
router.post(
    '/delete',
    validationMiddleware(QuoteIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as QuoteIdDto;
        const result = await quotationService.delete(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * POST /updateStatus
 * 报价单业务状态变更:已报价/成交/未成交 间自由切换,同状态幂等成功;
 * 标记成交时自动生成销售订单(一单只生成一张,重复成交关联既有订单;
 * 状态改回后订单保留;order_title 仅成交时生效,为生成订单的名称)
 * Body: user_id-操作人(必填), quote_id-报价单ID(必填),
 *       biz_status-目标状态1已报价/2成交/3未成交(必填), order_title-订单名称(可选,成交时生效)
 */
router.post(
    '/updateStatus',
    validationMiddleware(UpdateQuoteBizStatusDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as UpdateQuoteBizStatusDto;
        const result = await quotationService.updateBizStatus(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * GET /pdf
 * 报价单PDF预览/下载:按报价单模板版式实时渲染并上传 MinIO,
 * 返回预览地址 url 与文件名 file_name(前端据此打开/下载)
 * Query: quote_id-报价单ID(必填)
 */
router.get(
    '/pdf',
    validationMiddleware(QuoteIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = plainToInstance(QuoteIdDto, req.query);
        const result = await quotationService.previewPdf(dto);
        res.locals.datas = result;
        next();
    })
);

export default router;
