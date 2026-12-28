import { Router, Request, Response, NextFunction } from 'express';
import { plainToInstance } from 'class-transformer';
import { validationMiddleware } from '../middleware/paramsValidator';
import { asyncHandler } from '../middleware/errorHandler.middleware';
import {
    BindContractInvoiceDto,
    ContractIdDto,
    CreateContractDto,
    DeleteContractDto,
    ListContractDto,
    ListUnboundContractInvoiceDto,
    UnbindContractInvoiceDto,
    UpdateContractDto,
    UpdateContractStatusDto,
} from '../dto/contract.dto';
import { contractService } from '../service/contract';

const router = Router();

/**
 * POST /create
 * 新建合同:编号 {年份}{前缀}-{4位年度序号} 由服务端生成(按前缀+年份从1001递增,跨年重置);
 * 分类专属字段归属/子类型固定枚举/必填项由服务层校验;合同明细仅收入类可传
 * Body: user_id-创建人(必填), category-分类1收入/2支出/3人力/4资产/5其他(必填),
 *       description-描述(必填), sign_date-签订日期YYYY-MM-DD(必填),
 *       其余字段见 DTO(均可选,专属字段归属错误将被拦截)
 */
router.post(
    '/create',
    validationMiddleware(CreateContractDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        // validationMiddleware 已将校验通过的 DTO 回写到 req.body
        const dto = req.body as CreateContractDto;
        const result = await contractService.create(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * POST /update
 * 修改合同:分类与编号不可改,合同状态走 /updateStatus;分类专属字段按既有分类校验;
 * items 传入时整单替换明细(仅收入类);attachments 传入时整组替换
 * Body: user_id-操作人(必填), contract_id-合同ID(必填), 其余字段见 DTO(均可选)
 */
router.post(
    '/update',
    validationMiddleware(UpdateContractDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as UpdateContractDto;
        const result = await contractService.update(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * GET /list
 * 分页查询合同列表:只查正常状态,按签订日期降序
 * Query: pageIndex/pageSize-分页(必填), category-分类1~5(必填),
 *       contract_status-合同状态1执行中/2已终止(可选), keyword-关键字(编号/对方单位/描述模糊,可选)
 */
router.get(
    '/list',
    validationMiddleware(ListContractDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = plainToInstance(ListContractDto, req.query);
        const result = await contractService.list(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * GET /detail
 * 合同详情:返回主表全部业务字段;收入类附带明细行;附件含可预览地址;已绑发票返回摘要
 * Query: contract_id-合同ID(必填)
 */
router.get(
    '/detail',
    validationMiddleware(ContractIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = plainToInstance(ContractIdDto, req.query);
        const result = await contractService.detail(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * POST /delete
 * 删除合同(软删除):status 置为2(停用);已绑发票关联随数据保留,不回收发票
 * Body: user_id-操作人(必填), contract_id-合同ID(必填)
 */
router.post(
    '/delete',
    validationMiddleware(DeleteContractDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as DeleteContractDto;
        const result = await contractService.delete(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * POST /updateStatus
 * 合同状态变更:执行中/已终止 间手动切换,同状态幂等成功
 * Body: user_id-操作人(必填), contract_id-合同ID(必填), contract_status-目标状态1执行中/2已终止(必填)
 */
router.post(
    '/updateStatus',
    validationMiddleware(UpdateContractStatusDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as UpdateContractStatusDto;
        const result = await contractService.updateStatus(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * GET /unboundInvoiceList
 * 分页查询未绑定合同的可关联发票列表:收入查销项、支出查进项,
 * 排除已被任何正常合同绑定的发票(解绑后重新出现);人力/资产/其他返回错误
 * Query: pageIndex/pageSize-分页(必填), category-合同分类1收入/2支出(必填),
 *       keyword-关键字(发票号码/销售方/购买方模糊,可选)
 */
router.get(
    '/unboundInvoiceList',
    validationMiddleware(ListUnboundContractInvoiceDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = plainToInstance(ListUnboundContractInvoiceDto, req.query);
        const result = await contractService.listUnboundInvoices(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * POST /bindInvoice
 * 绑定发票:收入只可绑销项、支出只可绑进项,人力/资产/其他不支持;
 * 已被其他合同绑定的发票拦截(同一发票至多归属一个合同);
 * 纯引用不改发票状态;本合同已绑定的幂等跳过
 * Body: user_id-操作人(必填), contract_id-合同ID(必填), invoice_ids-发票ID数组(必填)
 */
router.post(
    '/bindInvoice',
    validationMiddleware(BindContractInvoiceDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as BindContractInvoiceDto;
        const result = await contractService.bindInvoices(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * POST /unbindInvoice
 * 解绑发票:从合同移除指定关联,未绑定的幂等跳过
 * Body: user_id-操作人(必填), contract_id-合同ID(必填), invoice_ids-发票ID数组(必填)
 */
router.post(
    '/unbindInvoice',
    validationMiddleware(UnbindContractInvoiceDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as UnbindContractInvoiceDto;
        const result = await contractService.unbindInvoices(dto);
        res.locals.datas = result;
        next();
    })
);

export default router;
