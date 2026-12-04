import { Router, Request, Response, NextFunction } from 'express';
import { plainToInstance } from 'class-transformer';
import { validationMiddleware } from '../middleware/paramsValidator';
import { asyncHandler } from '../middleware/errorHandler.middleware';
import {
    CreateCustomerDto,
    ListCustomerDto,
    UpdateCustomerDto,
    UpdateCustomerStatusDto,
} from '../dto/customer.dto';
import { customerService } from '../service/sale';

const router = Router();

/**
 * POST /create
 * 新建客户档案:报价单等销售单据的客户主数据,单据以快照冗余客户信息
 * Body: customer_name-客户名称(必填), contact_name-联系人(必填),
 *       contact_phone-联系方式(必填), address-客户地址(可选), remark-备注(可选)
 */
router.post(
    '/create',
    validationMiddleware(CreateCustomerDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        // validationMiddleware 已将校验通过的 DTO 回写到 req.body
        const dto = req.body as CreateCustomerDto;
        const result = await customerService.create(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * POST /update
 * 修改客户档案:仅正常状态客户可修改,仅更新传入字段;
 * 修改不影响已引用该客户的历史报价单快照
 * Body: customer_id-客户ID(必填), 其余字段见 DTO(均可选)
 */
router.post(
    '/update',
    validationMiddleware(UpdateCustomerDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as UpdateCustomerDto;
        const result = await customerService.update(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * GET /list
 * 分页查询客户档案列表:默认只查正常状态,status=2 查停用列表(恢复用)
 * Query: pageIndex/pageSize-分页(必填), status-状态1正常/2停用(可选),
 *       keyword-关键字(客户名称/联系方式模糊,可选)
 */
router.get(
    '/list',
    validationMiddleware(ListCustomerDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = plainToInstance(ListCustomerDto, req.query);
        const result = await customerService.list(dto);
        res.locals.datas = result;
        next();
    })
);

/**
 * POST /updateStatus
 * 客户档案停用/启用:无物理删除,停用后不出现在新建报价单的客户下拉中,
 * 已引用该客户的历史报价单快照不受影响;重复设置同状态幂等成功
 * Body: customer_id-客户ID(必填), status-目标状态1正常/2停用(必填)
 */
router.post(
    '/updateStatus',
    validationMiddleware(UpdateCustomerStatusDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as UpdateCustomerStatusDto;
        const result = await customerService.updateStatus(dto);
        res.locals.datas = result;
        next();
    })
);

export default router;
