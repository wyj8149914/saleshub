import { Router, Request, Response, NextFunction } from 'express';
import { plainToInstance } from 'class-transformer';
import { validationMiddleware } from '../middleware/paramsValidator';
import { asyncHandler } from '../middleware/errorHandler.middleware';
import {
    AddInspectionDto,
    AddMaterialDto,
    AddStepDto,
    CompletePackageDto,
    CreateInspectionTemplateDto,
    CreateProductionDto,
    CreateStepTemplateDto,
    InspectionActionDto,
    ListProductionDto,
    MaterialIdDto,
    ProductionDetailDto,
    ProductionIdDto,
    ProductionStockOutDto,
    SalesOrderIdDto,
    ShipOrderDto,
    StepIdDto,
    TemplateIdDto,
    UpdateInspectionDto,
    UpdateInspectionTemplateDto,
    UpdatePhaseSettingDto,
    UpdateProductionDto,
    UpdateStepDto,
    UpdateStepTemplateDto,
} from '../dto/production.dto';
import { productionOrderService, productionTemplateService } from '../service/production';

const router = Router();

// ============ 生产步骤模板 ============

/**
 * GET /template/list
 * 查询生产步骤模板列表(含模板项,按 sort_order 排序)
 */
router.get(
    '/template/list',
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        res.locals.datas = await productionTemplateService.listStepTemplates();
        next();
    })
);

/**
 * POST /template/create
 * 新建生产步骤模板:仅 admin;步骤按提交顺序落 sort_order;设为默认时取消其它默认
 * Body: user_id(必填), template_name(必填), steps[{step_name,step_type}](至少1项),
 *       is_default(1-否,2-是,可选), remark(可选)
 */
router.post(
    '/template/create',
    validationMiddleware(CreateStepTemplateDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as CreateStepTemplateDto;
        res.locals.datas = await productionTemplateService.createStepTemplate(dto);
        next();
    })
);

/**
 * POST /template/update
 * 修改生产步骤模板:仅 admin;steps 传入时整体替换
 * Body: user_id(必填), template_id(必填), 其余字段可选
 */
router.post(
    '/template/update',
    validationMiddleware(UpdateStepTemplateDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as UpdateStepTemplateDto;
        res.locals.datas = await productionTemplateService.updateStepTemplate(dto);
        next();
    })
);

/**
 * POST /template/delete
 * 删除生产步骤模板(软删除,已生成的生产订单步骤不受影响)
 * Body: user_id(必填), template_id(必填)
 */
router.post(
    '/template/delete',
    validationMiddleware(TemplateIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as TemplateIdDto;
        res.locals.datas = await productionTemplateService.deleteStepTemplate(dto);
        next();
    })
);

// ============ 检验模板 ============

/**
 * GET /inspectionTemplate/list
 * 查询检验模板列表(含检验项,按 sort_order 排序)
 */
router.get(
    '/inspectionTemplate/list',
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        res.locals.datas = await productionTemplateService.listInspectionTemplates();
        next();
    })
);

/**
 * POST /inspectionTemplate/create
 * 新建检验模板:仅 admin;检验项按提交顺序落 sort_order
 * Body: user_id(必填), template_name(必填), items[{item_name,criteria}](至少1项)
 */
router.post(
    '/inspectionTemplate/create',
    validationMiddleware(CreateInspectionTemplateDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as CreateInspectionTemplateDto;
        res.locals.datas = await productionTemplateService.createInspectionTemplate(dto);
        next();
    })
);

/**
 * POST /inspectionTemplate/update
 * 修改检验模板:仅 admin;items 传入时整体替换
 * Body: user_id(必填), template_id(必填), 其余字段可选
 */
router.post(
    '/inspectionTemplate/update',
    validationMiddleware(UpdateInspectionTemplateDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as UpdateInspectionTemplateDto;
        res.locals.datas = await productionTemplateService.updateInspectionTemplate(dto);
        next();
    })
);

/**
 * POST /inspectionTemplate/delete
 * 删除检验模板(软删除,已生成的检验项不受影响)
 * Body: user_id(必填), template_id(必填)
 */
router.post(
    '/inspectionTemplate/delete',
    validationMiddleware(TemplateIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as TemplateIdDto;
        res.locals.datas = await productionTemplateService.deleteInspectionTemplate(dto);
        next();
    })
);

// ============ 生产订单 ============

/**
 * POST /create
 * 创建生产订单:仅 admin;必须关联销售订单;一单多产品行,同一产品不可与
 * 该订单其它未取消生产订单重复;步骤/检验项由模板生成;编号 SC+日期+3位 服务端生成
 * Body: user_id, sales_order_id, items[{product_id,quantity}](必填),
 *       template_id/inspection_template_id/remark(可选)
 */
router.post(
    '/create',
    validationMiddleware(CreateProductionDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as CreateProductionDto;
        res.locals.datas = await productionOrderService.create(dto);
        next();
    })
);

/**
 * POST /update
 * 编辑生产订单:仅 admin;仅待生产状态可编辑;
 * 产品行整体替换(校验与创建一致:本单不重复、与该订单其它未取消生产订单不冲突),
 * 备注可选更新;关联销售订单与模板不可变更
 * Body: user_id, production_id, items[{product_id,quantity}](必填), remark(可选)
 */
router.post(
    '/update',
    validationMiddleware(UpdateProductionDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as UpdateProductionDto;
        res.locals.datas = await productionOrderService.update(dto);
        next();
    })
);

/**
 * POST /delete
 * 删除生产订单:仅 admin;已出库不可删除;事务内软删除主表及产品行、
 * 生产步骤、备料补充零件、检验项、包装材料,未完成关联待办一并删除
 * Body: user_id, production_id(必填)
 */
router.post(
    '/delete',
    validationMiddleware(ProductionIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as ProductionIdDto;
        res.locals.datas = await productionOrderService.remove(dto);
        next();
    })
);

/**
 * GET /list
 * 分页查询生产订单列表:支持状态(单值/逗号分隔列表)、关联订单、关键字筛选
 * Query: pageIndex/pageSize(必填), production_status, production_status_list(如"4,5"),
 *       sales_order_id, keyword(生产单号/销售单号/产品名模糊)
 */
router.get(
    '/list',
    validationMiddleware(ListProductionDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = plainToInstance(ListProductionDto, req.query);
        res.locals.datas = await productionOrderService.list(dto);
        next();
    })
);

/**
 * GET /listByOrder
 * 查询某销售订单名下的生产订单列表(销售订单详情展示用)
 * Query: sales_order_id(必填)
 */
router.get(
    '/listByOrder',
    validationMiddleware(SalesOrderIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = plainToInstance(SalesOrderIdDto, req.query);
        res.locals.datas = await productionOrderService.listByOrder(dto.sales_order_id);
        next();
    })
);

/**
 * GET /detail
 * 生产订单详情:产品行/步骤(含负责人姓名)/补充零件/BOM展开/检验项/包装材料
 * Query: production_id(必填)
 */
router.get(
    '/detail',
    validationMiddleware(ProductionDetailDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = plainToInstance(ProductionDetailDto, req.query);
        res.locals.datas = await productionOrderService.detail(dto);
        next();
    })
);

/**
 * POST /cancel
 * 取消生产订单:仅 admin;已出库/已取消不可取消
 * Body: user_id, production_id(必填)
 */
router.post(
    '/cancel',
    validationMiddleware(ProductionIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as ProductionIdDto;
        res.locals.datas = await productionOrderService.cancel(dto);
        next();
    })
);

// ============ 生产步骤 ============

/**
 * POST /step/add
 * 新增生产步骤:仅 admin;追加到序列末尾;仅待生产/生产中可添加
 * Body: user_id, production_id, step_name, step_type(必填),
 *       deadline/owner_user_id/add_todo/make_type/supplier_note(可选)
 */
router.post(
    '/step/add',
    validationMiddleware(AddStepDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as AddStepDto;
        res.locals.datas = await productionOrderService.addStep(dto);
        next();
    })
);

/**
 * POST /step/update
 * 修改生产步骤:负责人或 admin;仅待生产/生产中且未完成步骤可改;
 * 待办随 add_todo/负责人/截止日期自动联动
 * Body: user_id, step_id(必填), 其余字段可选(仅更新传入字段)
 */
router.post(
    '/step/update',
    validationMiddleware(UpdateStepDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as UpdateStepDto;
        res.locals.datas = await productionOrderService.updateStep(dto);
        next();
    })
);

/**
 * POST /step/complete
 * 完成生产步骤:负责人或 admin;前序步骤须全部完成;
 * 备料BOM步骤完成时合并出库(库存不足拦截);全部完成自动进入检验
 * Body: user_id, step_id(必填)
 */
router.post(
    '/step/complete',
    validationMiddleware(StepIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as StepIdDto;
        res.locals.datas = await productionOrderService.completeStep(dto);
        next();
    })
);

/**
 * POST /step/delete
 * 删除生产步骤:仅 admin;未完成且订单待生产/生产中可删;剩余步骤重新排序
 * Body: user_id, step_id(必填)
 */
router.post(
    '/step/delete',
    validationMiddleware(StepIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as StepIdDto;
        res.locals.datas = await productionOrderService.deleteStep(dto);
        next();
    })
);

// ============ 备料补充零件 ============

/**
 * POST /step/material/add
 * 新增备料补充零件:步骤负责人或 admin;仅备料BOM步骤且未完成
 * Body: user_id, step_id, item_id, spec_id, quantity(必填)
 */
router.post(
    '/step/material/add',
    validationMiddleware(AddMaterialDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as AddMaterialDto;
        res.locals.datas = await productionOrderService.addStepMaterial(dto);
        next();
    })
);

/**
 * POST /step/material/delete
 * 删除备料补充零件:步骤负责人或 admin;已出库(步骤完成)后不可删
 * Body: user_id, material_id(必填)
 */
router.post(
    '/step/material/delete',
    validationMiddleware(MaterialIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as MaterialIdDto;
        res.locals.datas = await productionOrderService.deleteStepMaterial(dto);
        next();
    })
);

// ============ 检验 ============

/**
 * POST /inspection/update
 * 修改检验项:仅 admin;仅检验中状态(判定合格/不合格、基准、备注)
 * Body: user_id, inspection_id(必填), item_name/criteria/is_passed/remark(可选)
 */
router.post(
    '/inspection/update',
    validationMiddleware(UpdateInspectionDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as UpdateInspectionDto;
        res.locals.datas = await productionOrderService.updateInspection(dto);
        next();
    })
);

/**
 * POST /inspection/add
 * 新增检验项:仅 admin;仅检验中状态
 * Body: user_id, production_id, item_name(必填), criteria(可选)
 */
router.post(
    '/inspection/add',
    validationMiddleware(AddInspectionDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as AddInspectionDto;
        res.locals.datas = await productionOrderService.addInspection(dto);
        next();
    })
);

/**
 * POST /inspection/delete
 * 删除检验项:仅 admin;仅检验中状态
 * Body: user_id, inspection_id(必填)
 */
router.post(
    '/inspection/delete',
    validationMiddleware(InspectionActionDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as InspectionActionDto;
        res.locals.datas = await productionOrderService.deleteInspection(dto);
        next();
    })
);

/**
 * POST /inspection/complete
 * 完成检验:仅 admin;至少一项且全部合格,否则拦截可重新判定;
 * 完成后进入包装阶段
 * Body: user_id, production_id(必填)
 */
router.post(
    '/inspection/complete',
    validationMiddleware(InspectionActionDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as InspectionActionDto;
        res.locals.datas = await productionOrderService.completeInspection(dto);
        next();
    })
);

// ============ 包装 ============

/**
 * POST /package/material/add
 * 新增包装材料:仅 admin;仅包装中状态
 * Body: user_id, production_id, item_id, spec_id, quantity(必填)
 */
router.post(
    '/package/material/add',
    validationMiddleware(AddMaterialDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as AddMaterialDto;
        res.locals.datas = await productionOrderService.addPackageMaterial(dto);
        next();
    })
);

/**
 * POST /package/material/delete
 * 删除包装材料:仅 admin;仅包装中状态
 * Body: user_id, material_id(必填)
 */
router.post(
    '/package/material/delete',
    validationMiddleware(MaterialIdDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as MaterialIdDto;
        res.locals.datas = await productionOrderService.deletePackageMaterial(dto);
        next();
    })
);

/**
 * POST /package/complete
 * 完成包装:仅 admin;材料非空时合并生成一张出库单(库存不足拦截);
 * 完成后进入待发货
 * Body: user_id, production_id(必填), date(可选,默认当天)
 */
router.post(
    '/package/complete',
    validationMiddleware(CompletePackageDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as CompletePackageDto;
        res.locals.datas = await productionOrderService.completePackage(dto);
        next();
    })
);

/**
 * POST /phase/update
 * 检验/包装阶段设置:仅 admin;检验/包装各作为整阶段设置一份(检验项不单独设置),
 * 检验设置到检验中为止、包装设置到包装中为止可改(可提前配置);
 * 开启待办且负责人+截止日期齐全时自动联动待办,阶段完成时自动完结
 * Body: user_id, production_id(必填), phase-1-检验/2-包装(必填),
 *       deadline/owner_user_id/add_todo/todo_remark(可选,空字符串表示清空)
 */
router.post(
    '/phase/update',
    validationMiddleware(UpdatePhaseSettingDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as UpdatePhaseSettingDto;
        res.locals.datas = await productionOrderService.updatePhaseSetting(dto);
        next();
    })
);

// ============ 发货 ============

/**
 * POST /stockOut
 * 生产订单出库:仅 admin;仅待出库状态可出库;明细为「零件+规格+仓库(可空=未分配)」,
 * 与批量出库一致的校验(库存不足整单拦截);出库成功后生产订单 5-待出库 变为 6-已出库
 * Body: user_id, production_id, date(可选), items[{item_id,spec_id,quantity,warehouse_id?}](必填)
 */
router.post(
    '/stockOut',
    validationMiddleware(ProductionStockOutDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as ProductionStockOutDto;
        res.locals.datas = await productionOrderService.stockOutOrder(dto);
        next();
    })
);

/**
 * POST /ship
 * 销售订单发货:仅 admin;校验关联生产订单全部已出库(无生产订单可直接发货);
 * 事务内回写发货字段并将销售订单置 2-已发货(生产订单状态由出库操作推进)
 * Body: user_id, order_id, shipment_no, shipment_images[](必填)
 */
router.post(
    '/ship',
    validationMiddleware(ShipOrderDto),
    asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
        const dto = req.body as ShipOrderDto;
        res.locals.datas = await productionOrderService.ship(dto);
        next();
    })
);

export default router;
