import dayjs from 'dayjs';
import { EntityManager, In } from 'typeorm';
import { v7 } from 'uuid';
import { AppDataSource } from '../../config/database.config';
import { InventoryItem, InventoryItemSpec } from '../../entity/item.entity';
import { Product, ProductItem } from '../../entity/product.entity';
import { SalesOrder } from '../../entity/salesOrder.entity';
import { Todo, TodoExecutor } from '../../entity/todo.entity';
import { User } from '../../entity/user.entity';
import {
    ProductionInspection,
    ProductionOrder,
    ProductionOrderItem,
    ProductionPackageMaterial,
    ProductionStep,
    ProductionStepMaterial,
    ProductionStepTemplate,
    ProductionStepTemplateItem,
    InspectionTemplate,
    InspectionTemplateItem,
} from '../../entity/productionOrder.entity';
import {
    AddInspectionDto,
    AddMaterialDto,
    AddStepDto,
    CompletePackageDto,
    CreateProductionDto,
    InspectionActionDto,
    ListProductionDto,
    MaterialIdDto,
    ProductionDetailDto,
    ProductionIdDto,
    ProductionStockOutDto,
    ShipOrderDto,
    StepIdDto,
    UpdateInspectionDto,
    UpdatePhaseSettingDto,
    UpdateProductionDto,
    UpdateStepDto,
} from '../../dto/production.dto';
import { getLogger } from '../../utils/logger.util';
import { BusinessError } from '../../utils/error.util';
import { checkAdmin } from '../common';
import { recordOperation } from '../log';
import { stockService } from '../inventory';
import { CommonStatus, YesNo } from '../../interfaces/common.enum';
import { OrderStatus } from '../../interfaces/salesOrder.enum';
import {
    InspectResult,
    ProductionPhase,
    ProductionStatus,
    StepType,
} from '../../interfaces/production.enum';

/** 列表条目 */
interface ProductionListItem {
    production_id: string;
    production_no: string;
    sales_order_id: string;
    sales_order_no: string;
    production_status: number;
    /** 产品行汇总文案(如:产品A×2、产品B×1) */
    products: string;
    remark: string | null;
    user_id: string;
    create_time: string;
}

/** 列表响应 */
interface ProductionListResult {
    result: number;
    msg: string;
    datas?: { total: number; items: ProductionListItem[] };
}

/** 详情响应 */
interface ProductionDetailResult {
    result: number;
    msg: string;
    datas?: Record<string, unknown>;
}

/** 通用操作响应 */
interface ProductionOpResult {
    result: number;
    msg: string;
}

/** 创建响应 */
interface ProductionCreateResult {
    result: number;
    msg: string;
    datas?: { production_id: string; production_no: string };
}

/** 待办联动参数(生产步骤与检验/包装阶段设置共用) */
interface LinkedTodoParams {
    /** 当前关联待办ID(可为 null) */
    todoId: string | null;
    /** 是否添加待办:2-是 */
    addTodo: number;
    /** 负责人用户ID */
    ownerUserId: string | null;
    /** 截止日期 */
    deadline: Date | null;
    /** 待办标题 */
    title: string;
    /** 待办备注(空时用默认文案) */
    remark: string;
    /** 操作人用户ID(创建待办时记录创建人) */
    operatorId: string;
    /** 回写关联待办ID(创建后写入新ID,关闭时写 null) */
    onTodoIdChange: (todoId: string | null) => Promise<void>;
}

/** 待办完成联动完成阶段入参(仅供待办中心完成待办时联动调用) */
interface PhaseTodoCompleteDto {
    /** 操作人用户ID */
    user_id: string;
    /** 待办ID */
    todo_id: string;
}

export class ProductionOrderService {
    private productionRepository = AppDataSource.getRepository(ProductionOrder);
    private itemRepository = AppDataSource.getRepository(ProductionOrderItem);
    private stepRepository = AppDataSource.getRepository(ProductionStep);
    private stepMaterialRepository = AppDataSource.getRepository(ProductionStepMaterial);
    private inspectionRepository = AppDataSource.getRepository(ProductionInspection);
    private packageMaterialRepository = AppDataSource.getRepository(ProductionPackageMaterial);
    private stepTemplateRepository = AppDataSource.getRepository(ProductionStepTemplate);
    private inspectionTemplateRepository = AppDataSource.getRepository(InspectionTemplate);
    private salesOrderRepository = AppDataSource.getRepository(SalesOrder);
    private productRepository = AppDataSource.getRepository(Product);
    private productItemRepository = AppDataSource.getRepository(ProductItem);
    private inventorySpecRepository = AppDataSource.getRepository(InventoryItemSpec);
    private todoRepository = AppDataSource.getRepository(Todo);
    private todoExecutorRepository = AppDataSource.getRepository(TodoExecutor);
    private logger = getLogger('PRODUCTION_SERV');

    // ============ 生产订单 ============

    /**
     * 创建生产订单(POST /production/create)
     * - 仅 admin 可操作;必须关联销售订单(未取消)
     * - 一单多产品行:同一产品不可重复出现在本单及该订单其它未取消的生产订单中
     * - 生产步骤/检验项分别由所选模板生成(未指定时用默认模板)
     * - 初始状态 1-待生产;编号 SC+8位日期+3位当日递增 在事务内生成
     */
    async create(dto: CreateProductionDto): Promise<ProductionCreateResult> {
        try {
            // 1. 权限:仅 admin
            const denyMsg = await checkAdmin(dto.user_id, '仅管理员可创建生产订单');
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            // 2. 校验销售订单存在且未取消
            const order = await this.salesOrderRepository.findOne({
                where: { order_id: dto.sales_order_id, status: CommonStatus.Normal },
            });
            if (!order) {
                return { result: 1, msg: '销售订单不存在或已停用' };
            }
            if (order.order_status === OrderStatus.Cancelled) {
                return { result: 1, msg: '已取消的销售订单不可创建生产订单' };
            }

            // 3. 校验产品行:本单内不可重复,且产品存在
            const productIds = dto.items.map((item) => item.product_id);
            if (new Set(productIds).size !== productIds.length) {
                return { result: 1, msg: '产品行存在重复产品' };
            }
            const products = await this.productRepository.find({
                where: { product_id: In(productIds), status: CommonStatus.Normal },
            });
            if (products.length !== productIds.length) {
                return { result: 1, msg: '产品不存在或已停用' };
            }
            const productMap = new Map(products.map((p) => [p.product_id, p]));

            // 4. 校验同一产品未出现在该订单其它未取消的生产订单中
            const activeProductions = await this.productionRepository.find({
                where: { sales_order_id: dto.sales_order_id, status: CommonStatus.Normal },
                select: ['production_id', 'production_no'],
            });
            const activeIds = activeProductions
                .filter((p) => p.production_status !== ProductionStatus.Cancelled)
                .map((p) => p.production_id);
            if (activeIds.length) {
                const conflicts = await this.itemRepository
                    .createQueryBuilder('item')
                    .where('item.production_id IN (:...ids)', { ids: activeIds })
                    .andWhere('item.product_id IN (:...productIds)', { productIds })
                    .andWhere('item.status = :status', { status: CommonStatus.Normal })
                    .getMany();
                if (conflicts.length) {
                    const names = [
                        ...new Set(conflicts.map((c) => productMap.get(c.product_id)?.name ?? '')),
                    ];
                    return {
                        result: 1,
                        msg: `产品「${names.join('、')}」已存在于该订单的其它生产订单中`,
                    };
                }
            }

            // 5. 解析步骤模板与检验模板(未指定用默认)
            const stepTemplate = await this.resolveTemplate(
                this.stepTemplateRepository,
                dto.template_id,
                '步骤模板'
            );
            if (typeof stepTemplate === 'string') {
                return { result: 1, msg: stepTemplate };
            }
            const inspectionTemplate = await this.resolveTemplate(
                this.inspectionTemplateRepository,
                dto.inspection_template_id,
                '检验模板'
            );
            if (typeof inspectionTemplate === 'string') {
                return { result: 1, msg: inspectionTemplate };
            }

            const saved = await AppDataSource.transaction(async (manager) => {
                const now = new Date();
                const productionNo = await generateProductionNo(manager);
                const production = manager.create(ProductionOrder, {
                    production_id: v7().replace(/-/g, ''),
                    production_no: productionNo,
                    sales_order_id: order.order_id,
                    sales_order_no: order.order_no,
                    template_id: stepTemplate.template_id,
                    production_status: ProductionStatus.Pending,
                    remark: dto.remark ?? null,
                    user_id: dto.user_id,
                    status: CommonStatus.Normal,
                    create_time: now,
                    update_time: now,
                });
                await manager.save(production);

                // 产品行(名称快照)
                const itemRows = dto.items.map((item) =>
                    manager.create(ProductionOrderItem, {
                        item_id: v7().replace(/-/g, ''),
                        production_id: production.production_id,
                        product_id: item.product_id,
                        product_name: productMap.get(item.product_id)?.name ?? '',
                        quantity: item.quantity,
                        status: CommonStatus.Normal,
                        create_time: now,
                        update_time: now,
                    })
                );
                await manager.save(itemRows);

                // 由步骤模板生成步骤实例(严格串行)
                const templateItems = await manager.find(ProductionStepTemplateItem, {
                    where: { template_id: stepTemplate.template_id, status: CommonStatus.Normal },
                    order: { sort_order: 'ASC' },
                });
                const stepRows = templateItems.map((tplItem) =>
                    manager.create(ProductionStep, {
                        step_id: v7().replace(/-/g, ''),
                        production_id: production.production_id,
                        step_name: tplItem.step_name,
                        step_type: tplItem.step_type,
                        sort_order: tplItem.sort_order,
                        deadline: null,
                        owner_user_id: null,
                        add_todo: YesNo.Yes,
                        todo_id: null,
                        is_completed: YesNo.No,
                        completed_time: null,
                        make_type: null,
                        supplier_note: null,
                        status: CommonStatus.Normal,
                        create_time: now,
                        update_time: now,
                    })
                );
                if (stepRows.length) {
                    await manager.save(stepRows);
                }

                // 由检验模板生成检验项实例(未判定)
                const inspItems = await manager.find(InspectionTemplateItem, {
                    where: {
                        template_id: inspectionTemplate.template_id,
                        status: CommonStatus.Normal,
                    },
                    order: { sort_order: 'ASC' },
                });
                const inspRows = inspItems.map((tplItem) =>
                    manager.create(ProductionInspection, {
                        inspection_id: v7().replace(/-/g, ''),
                        production_id: production.production_id,
                        item_name: tplItem.item_name,
                        criteria: tplItem.criteria,
                        is_passed: YesNo.No,
                        remark: null,
                        sort_order: tplItem.sort_order,
                        status: CommonStatus.Normal,
                        create_time: now,
                        update_time: now,
                    })
                );
                if (inspRows.length) {
                    await manager.save(inspRows);
                }

                this.logger.info('生产订单创建完成:', {
                    production_id: production.production_id,
                    production_no: production.production_no,
                });
                return production;
            });

            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'create_production',
                operationDesc: `创建生产订单「${saved.production_no}」(关联订单 ${order.order_no})`,
                operatorId: dto.user_id,
                targetType: 'production_order',
                targetId: saved.production_id,
                targetName: saved.production_no,
                newValue: JSON.stringify({
                    production_no: saved.production_no,
                    sales_order_no: order.order_no,
                    items: dto.items,
                    template: stepTemplate.template_name,
                    inspection_template: inspectionTemplate.template_name,
                }),
            });
            return {
                result: 0,
                msg: '创建成功',
                datas: { production_id: saved.production_id, production_no: saved.production_no },
            };
        } catch (error) {
            this.logger.error('生产订单创建失败:', error);
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'create_production',
                operationDesc: '创建生产订单失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
            });
            if (error instanceof BusinessError) {
                return { result: 1, msg: error.message };
            }
            return { result: 1, msg: '创建失败' };
        }
    }

    /**
     * 分页查询生产订单列表(GET /production/list)
     * - 只查正常状态;支持状态(单值或逗号分隔列表)、关联订单、关键字筛选
     * - 关键字对生产订单编号/销售订单编号/产品名称模糊匹配
     * - 产品行汇总批量联查后内存组装
     */
    async list(dto: ListProductionDto): Promise<ProductionListResult> {
        try {
            const queryBuilder = this.productionRepository
                .createQueryBuilder('po')
                .select([
                    'po.production_id AS production_id',
                    'po.production_no AS production_no',
                    'po.sales_order_id AS sales_order_id',
                    'po.sales_order_no AS sales_order_no',
                    'po.production_status AS production_status',
                    'po.remark AS remark',
                    'po.user_id AS user_id',
                    "to_char(po.create_time, 'YYYY-MM-DD HH24:MI:SS') AS create_time",
                ])
                .where('po.status = :status', { status: CommonStatus.Normal });

            // 状态筛选:单值或逗号分隔列表
            if (dto.production_status) {
                queryBuilder.andWhere('po.production_status = :statusValue', {
                    statusValue: dto.production_status,
                });
            } else if (dto.production_status_list) {
                const statusList = dto.production_status_list
                    .split(',')
                    .map((s) => Number(s.trim()))
                    .filter((s) => Number.isInteger(s));
                if (statusList.length) {
                    queryBuilder.andWhere('po.production_status IN (:...statusList)', {
                        statusList,
                    });
                }
            }
            if (dto.sales_order_id) {
                queryBuilder.andWhere('po.sales_order_id = :salesOrderId', {
                    salesOrderId: dto.sales_order_id,
                });
            }
            if (dto.keyword) {
                queryBuilder.andWhere(
                    `(po.production_no LIKE :keyword OR po.sales_order_no LIKE :keyword
                      OR EXISTS (
                          SELECT 1 FROM inventory.production_order_item i
                          WHERE i.production_id = po.production_id
                            AND i.product_name LIKE :keyword AND i.status = 1
                      ))`,
                    { keyword: `%${dto.keyword}%` }
                );
            }

            const start = (dto.pageIndex - 1) * dto.pageSize;
            const total = await queryBuilder.getCount();
            const rows = await queryBuilder
                .orderBy('po.create_time', 'DESC')
                .limit(dto.pageSize)
                .offset(start)
                .getRawMany<ProductionListItem>();

            // 批量组装产品行汇总文案
            const productionIds = rows.map((row) => row.production_id);
            const productsMap = await this.loadProductSummary(productionIds);
            const items = rows.map((row) => ({
                ...row,
                products: productsMap.get(row.production_id) ?? '',
            }));

            return { result: 0, msg: 'success', datas: { total, items } };
        } catch (error) {
            this.logger.error('查询生产订单列表失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    /**
     * 查询某销售订单名下的生产订单列表(GET /production/listByOrder)
     * - 用于销售订单详情展示;只查正常状态,按创建时间降序
     */
    async listByOrder(salesOrderId: string): Promise<ProductionListResult> {
        try {
            const rows = await this.productionRepository.find({
                where: { sales_order_id: salesOrderId, status: CommonStatus.Normal },
                order: { create_time: 'DESC' },
            });
            const itemsMap = await this.loadProductSummary(rows.map((row) => row.production_id));
            const items: ProductionListItem[] = rows.map((row) => ({
                production_id: row.production_id,
                production_no: row.production_no,
                sales_order_id: row.sales_order_id,
                sales_order_no: row.sales_order_no,
                production_status: row.production_status,
                products: itemsMap.get(row.production_id) ?? '',
                remark: row.remark,
                user_id: row.user_id,
                create_time: dayjs(row.create_time).format('YYYY-MM-DD HH:mm:ss'),
            }));
            return { result: 0, msg: 'success', datas: { total: items.length, items } };
        } catch (error) {
            this.logger.error('查询订单生产订单列表失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    /**
     * 查询生产订单详情(GET /production/detail)
     * - 返回产品行、步骤(含负责人姓名)、备料补充零件、BOM 展开清单、
     *   检验项、包装材料(含零件名称/规格文案)
     */
    async detail(dto: ProductionDetailDto): Promise<ProductionDetailResult> {
        try {
            const production = await this.productionRepository.findOne({
                where: { production_id: dto.production_id, status: CommonStatus.Normal },
            });
            if (!production) {
                return { result: 1, msg: '生产订单不存在或已停用' };
            }

            // 并行查询各子表数据
            const [items, steps, stepMaterials, inspections, packageMaterials] = await Promise.all([
                this.itemRepository.find({
                    where: { production_id: production.production_id, status: CommonStatus.Normal },
                    order: { create_time: 'ASC' },
                }),
                this.stepRepository.find({
                    where: { production_id: production.production_id, status: CommonStatus.Normal },
                    order: { sort_order: 'ASC' },
                }),
                this.stepMaterialRepository.find({
                    where: { production_id: production.production_id, status: CommonStatus.Normal },
                    order: { create_time: 'ASC' },
                }),
                this.inspectionRepository.find({
                    where: { production_id: production.production_id, status: CommonStatus.Normal },
                    order: { sort_order: 'ASC' },
                }),
                this.packageMaterialRepository.find({
                    where: { production_id: production.production_id, status: CommonStatus.Normal },
                    order: { create_time: 'ASC' },
                }),
            ]);

            // 零件名称/规格文案(补充零件与包装材料共用)
            const allSpecIds = [
                ...new Set([...stepMaterials, ...packageMaterials].map((m) => m.spec_id)),
            ];
            const specTextMap = await this.loadSpecTexts(allSpecIds);

            // 负责人姓名(步骤 + 检验/包装阶段设置)
            const ownerIds = [
                ...new Set(
                    [
                        ...steps.map((s) => s.owner_user_id),
                        production.inspection_owner_user_id,
                        production.package_owner_user_id,
                    ].filter((id): id is string => !!id)
                ),
            ];
            const ownerMap = await this.loadUserNames(ownerIds);

            // BOM 展开清单(按产品行展开,数量=单台数量×生产数量)
            const bomItems = await this.expandBom(items);

            const datas = {
                ...production,
                create_time: dayjs(production.create_time).format('YYYY-MM-DD HH:mm:ss'),
                update_time: dayjs(production.update_time).format('YYYY-MM-DD HH:mm:ss'),
                inspection_completed_time: production.inspection_completed_time
                    ? dayjs(production.inspection_completed_time).format('YYYY-MM-DD HH:mm:ss')
                    : null,
                package_completed_time: production.package_completed_time
                    ? dayjs(production.package_completed_time).format('YYYY-MM-DD HH:mm:ss')
                    : null,
                items: items.map((item) => ({
                    item_id: item.item_id,
                    product_id: item.product_id,
                    product_name: item.product_name,
                    quantity: item.quantity,
                })),
                steps: steps.map((step) => ({
                    step_id: step.step_id,
                    step_name: step.step_name,
                    step_type: step.step_type,
                    sort_order: step.sort_order,
                    deadline: step.deadline ? dayjs(step.deadline).format('YYYY-MM-DD') : null,
                    owner_user_id: step.owner_user_id,
                    owner_name: step.owner_user_id
                        ? (ownerMap.get(step.owner_user_id) ?? null)
                        : null,
                    add_todo: step.add_todo,
                    todo_id: step.todo_id,
                    is_completed: step.is_completed,
                    completed_time: step.completed_time
                        ? dayjs(step.completed_time).format('YYYY-MM-DD HH:mm:ss')
                        : null,
                    make_type: step.make_type,
                    supplier_note: step.supplier_note,
                    todo_remark: step.todo_remark,
                })),
                // 检验/包装阶段设置(整阶段一份,检验项不单独设置)
                inspection_setting: {
                    deadline: production.inspection_deadline
                        ? dayjs(production.inspection_deadline).format('YYYY-MM-DD')
                        : null,
                    owner_user_id: production.inspection_owner_user_id,
                    owner_name: production.inspection_owner_user_id
                        ? (ownerMap.get(production.inspection_owner_user_id) ?? null)
                        : null,
                    add_todo: production.inspection_add_todo,
                    todo_remark: production.inspection_todo_remark,
                    todo_id: production.inspection_todo_id,
                },
                package_setting: {
                    deadline: production.package_deadline
                        ? dayjs(production.package_deadline).format('YYYY-MM-DD')
                        : null,
                    owner_user_id: production.package_owner_user_id,
                    owner_name: production.package_owner_user_id
                        ? (ownerMap.get(production.package_owner_user_id) ?? null)
                        : null,
                    add_todo: production.package_add_todo,
                    todo_remark: production.package_todo_remark,
                    todo_id: production.package_todo_id,
                },
                step_materials: stepMaterials.map((material) => ({
                    material_id: material.material_id,
                    step_id: material.step_id,
                    item_id: material.item_id,
                    spec_id: material.spec_id,
                    quantity: material.quantity,
                    ...(specTextMap.get(material.spec_id) ?? {}),
                })),
                bom_items: bomItems,
                inspections: inspections.map((inspection) => ({
                    inspection_id: inspection.inspection_id,
                    item_name: inspection.item_name,
                    criteria: inspection.criteria,
                    is_passed: inspection.is_passed,
                    remark: inspection.remark,
                    sort_order: inspection.sort_order,
                })),
                package_materials: packageMaterials.map((material) => ({
                    material_id: material.material_id,
                    item_id: material.item_id,
                    spec_id: material.spec_id,
                    quantity: material.quantity,
                    ...(specTextMap.get(material.spec_id) ?? {}),
                })),
            };
            return { result: 0, msg: 'success', datas };
        } catch (error) {
            this.logger.error('查询生产订单详情失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    /**
     * 取消生产订单(POST /production/cancel)
     * - 仅 admin 可操作;已出库(6)与已取消(9)不可取消
     * - 已出库的备料/包装材料不自动回退,明细见库存出库记录
     */
    async cancel(dto: ProductionIdDto): Promise<ProductionOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, '仅管理员可取消生产订单');
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const production = await this.productionRepository.findOne({
                where: { production_id: dto.production_id, status: CommonStatus.Normal },
            });
            if (!production) {
                return { result: 1, msg: '生产订单不存在或已停用' };
            }
            if (
                production.production_status === ProductionStatus.Shipped ||
                production.production_status === ProductionStatus.Cancelled
            ) {
                return { result: 1, msg: '已出库/已取消的生产订单不可取消' };
            }

            await this.productionRepository.update(
                { production_id: dto.production_id },
                { production_status: ProductionStatus.Cancelled, update_time: new Date() }
            );
            this.logger.info('生产订单取消完成:', { production_id: dto.production_id });

            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'cancel_production',
                operationDesc: `取消生产订单「${production.production_no}」`,
                operatorId: dto.user_id,
                targetType: 'production_order',
                targetId: production.production_id,
                targetName: production.production_no,
                oldValue: JSON.stringify({ production_status: production.production_status }),
                newValue: JSON.stringify({ production_status: ProductionStatus.Cancelled }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('生产订单取消失败:', error);
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'cancel_production',
                operationDesc: '取消生产订单失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
            });
            return { result: 1, msg: '取消失败' };
        }
    }

    /**
     * 编辑生产订单(POST /production/update)
     * - 仅 admin 可操作;仅 1-待生产 状态可编辑(生产开始后产品行/BOM 已在执行,不可变更)
     * - 关联销售订单与步骤/检验模板创建后不可变更;产品行整体替换,备注可选更新
     * - 产品行校验与创建一致:产品存在、本单不重复、与该订单其它未取消生产订单不冲突
     */
    async update(dto: UpdateProductionDto): Promise<ProductionOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, '仅管理员可编辑生产订单');
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const production = await this.productionRepository.findOne({
                where: { production_id: dto.production_id, status: CommonStatus.Normal },
            });
            if (!production) {
                return { result: 1, msg: '生产订单不存在或已停用' };
            }
            if (production.production_status !== ProductionStatus.Pending) {
                return { result: 1, msg: '仅待生产状态可编辑生产订单' };
            }

            // 产品行校验:本单内不可重复,且产品存在
            const productIds = dto.items.map((item) => item.product_id);
            if (new Set(productIds).size !== productIds.length) {
                return { result: 1, msg: '产品行存在重复产品' };
            }
            const products = await this.productRepository.find({
                where: { product_id: In(productIds), status: CommonStatus.Normal },
            });
            if (products.length !== productIds.length) {
                return { result: 1, msg: '产品不存在或已停用' };
            }
            const productMap = new Map(products.map((p) => [p.product_id, p]));

            // 同一产品不可出现在该订单其它未取消的生产订单中(排除自身)
            const otherProductions = await this.productionRepository.find({
                where: { sales_order_id: production.sales_order_id, status: CommonStatus.Normal },
                select: ['production_id'],
            });
            const otherIds = otherProductions
                .filter(
                    (p) =>
                        p.production_id !== production.production_id &&
                        p.production_status !== ProductionStatus.Cancelled
                )
                .map((p) => p.production_id);
            if (otherIds.length) {
                const conflicts = await this.itemRepository
                    .createQueryBuilder('item')
                    .where('item.production_id IN (:...ids)', { ids: otherIds })
                    .andWhere('item.product_id IN (:...productIds)', { productIds })
                    .andWhere('item.status = :status', { status: CommonStatus.Normal })
                    .getMany();
                if (conflicts.length) {
                    const names = [
                        ...new Set(conflicts.map((c) => productMap.get(c.product_id)?.name ?? '')),
                    ];
                    return {
                        result: 1,
                        msg: `产品「${names.join('、')}」已存在于该订单的其它生产订单中`,
                    };
                }
            }

            // 旧产品行快照(操作日志用)
            const oldItems = await this.itemRepository.find({
                where: { production_id: production.production_id, status: CommonStatus.Normal },
            });

            await AppDataSource.transaction(async (manager) => {
                const now = new Date();
                // 产品行整体替换:软删旧行后插入新行
                await manager.update(
                    ProductionOrderItem,
                    { production_id: production.production_id, status: CommonStatus.Normal },
                    { status: CommonStatus.Disabled, update_time: now }
                );
                const itemRows = dto.items.map((item) =>
                    manager.create(ProductionOrderItem, {
                        item_id: v7().replace(/-/g, ''),
                        production_id: production.production_id,
                        product_id: item.product_id,
                        product_name: productMap.get(item.product_id)?.name ?? '',
                        quantity: item.quantity,
                        status: CommonStatus.Normal,
                        create_time: now,
                        update_time: now,
                    })
                );
                await manager.save(itemRows);

                // 备注传空字符串表示清空,不传表示不修改
                const patch: Partial<ProductionOrder> = { update_time: now };
                if (dto.remark !== undefined) {
                    patch.remark = dto.remark || null;
                }
                await manager.update(
                    ProductionOrder,
                    { production_id: production.production_id },
                    patch
                );
            });

            this.logger.info('生产订单编辑完成:', { production_id: production.production_id });
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'update_production',
                operationDesc: `编辑生产订单「${production.production_no}」`,
                operatorId: dto.user_id,
                targetType: 'production_order',
                targetId: production.production_id,
                targetName: production.production_no,
                oldValue: JSON.stringify({
                    items: oldItems.map((item) => ({
                        product_id: item.product_id,
                        quantity: item.quantity,
                    })),
                    remark: production.remark,
                }),
                newValue: JSON.stringify({
                    items: dto.items,
                    remark: dto.remark !== undefined ? dto.remark || null : production.remark,
                }),
            });
            return { result: 0, msg: '保存成功' };
        } catch (error) {
            this.logger.error('生产订单编辑失败:', error);
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'update_production',
                operationDesc: '编辑生产订单失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetId: dto.production_id,
            });
            if (error instanceof BusinessError) {
                return { result: 1, msg: error.message };
            }
            return { result: 1, msg: '保存失败' };
        }
    }

    /**
     * 删除生产订单(POST /production/delete)
     * - 仅 admin 可操作;已出库(6)不可删除(物料已扣,需保留追溯),其余状态可删
     * - 事务内软删除主表及产品行、生产步骤、备料补充零件、检验项、包装材料,
     *   各步骤未完成的关联待办一并删除
     */
    async remove(dto: ProductionIdDto): Promise<ProductionOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, '仅管理员可删除生产订单');
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const production = await this.productionRepository.findOne({
                where: { production_id: dto.production_id, status: CommonStatus.Normal },
            });
            if (!production) {
                return { result: 1, msg: '生产订单不存在或已停用' };
            }
            if (production.production_status !== ProductionStatus.Cancelled) {
                return { result: 1, msg: '仅已取消的生产订单可删除' };
            }

            const now = new Date();
            await AppDataSource.transaction(async (manager) => {
                // 主表软删除
                await manager.update(
                    ProductionOrder,
                    { production_id: production.production_id },
                    { status: CommonStatus.Disabled, update_time: now }
                );
                // 产品行
                await manager.update(
                    ProductionOrderItem,
                    { production_id: production.production_id, status: CommonStatus.Normal },
                    { status: CommonStatus.Disabled, update_time: now }
                );
                // 生产步骤(先取出用于待办清理)
                const steps = await manager.find(ProductionStep, {
                    where: { production_id: production.production_id, status: CommonStatus.Normal },
                });
                await manager.update(
                    ProductionStep,
                    { production_id: production.production_id, status: CommonStatus.Normal },
                    { status: CommonStatus.Disabled, update_time: now }
                );
                // 备料补充零件 / 检验项 / 包装材料
                await manager.update(
                    ProductionStepMaterial,
                    { production_id: production.production_id, status: CommonStatus.Normal },
                    { status: CommonStatus.Disabled, update_time: now }
                );
                await manager.update(
                    ProductionInspection,
                    { production_id: production.production_id, status: CommonStatus.Normal },
                    { status: CommonStatus.Disabled, update_time: now }
                );
                await manager.update(
                    ProductionPackageMaterial,
                    { production_id: production.production_id, status: CommonStatus.Normal },
                    { status: CommonStatus.Disabled, update_time: now }
                );
                // 各步骤未完成的关联待办一并删除
                const todoIds = steps.map((s) => s.todo_id).filter((id): id is string => !!id);
                if (todoIds.length) {
                    await manager.update(
                        Todo,
                        {
                            todo_id: In(todoIds),
                            status: CommonStatus.Normal,
                            is_completed: YesNo.No,
                        },
                        { status: CommonStatus.Disabled, update_time: now }
                    );
                }
                // 检验/包装阶段未完成的关联待办一并删除
                const phaseTodoIds = [
                    production.inspection_todo_id,
                    production.package_todo_id,
                ].filter((id): id is string => !!id);
                if (phaseTodoIds.length) {
                    await manager.update(
                        Todo,
                        {
                            todo_id: In(phaseTodoIds),
                            status: CommonStatus.Normal,
                            is_completed: YesNo.No,
                        },
                        { status: CommonStatus.Disabled, update_time: now }
                    );
                }
            });

            this.logger.info('生产订单删除完成:', { production_id: production.production_id });
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'delete_production',
                operationDesc: `删除生产订单「${production.production_no}」`,
                operatorId: dto.user_id,
                targetType: 'production_order',
                targetId: production.production_id,
                targetName: production.production_no,
            });
            return { result: 0, msg: '删除成功' };
        } catch (error) {
            this.logger.error('生产订单删除失败:', error);
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'delete_production',
                operationDesc: '删除生产订单失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetId: dto.production_id,
            });
            if (error instanceof BusinessError) {
                return { result: 1, msg: error.message };
            }
            return { result: 1, msg: '删除失败' };
        }
    }

    // ============ 生产步骤 ============

    /**
     * 新增生产步骤(POST /production/step/add)
     * - 仅 admin 可操作;仅待生产/生产中状态可添加;新步骤追加到序列末尾
     */
    async addStep(dto: AddStepDto): Promise<ProductionOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, '仅管理员可添加生产步骤');
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const production = await this.productionRepository.findOne({
                where: { production_id: dto.production_id, status: CommonStatus.Normal },
            });
            if (!production) {
                return { result: 1, msg: '生产订单不存在或已停用' };
            }
            if (!this.isStepEditableStatus(production.production_status)) {
                return { result: 1, msg: '当前阶段不可调整生产步骤' };
            }

            // 追加到末尾
            const maxRow = await this.stepRepository
                .createQueryBuilder('step')
                .select('MAX(step.sort_order)', 'maxSort')
                .where('step.production_id = :pid AND step.status = :status', {
                    pid: production.production_id,
                    status: CommonStatus.Normal,
                })
                .getRawOne<{ maxSort: number }>();
            const now = new Date();
            const step = await this.stepRepository.save(
                this.stepRepository.create({
                    step_id: v7().replace(/-/g, ''),
                    production_id: production.production_id,
                    step_name: dto.step_name,
                    step_type: dto.step_type,
                    sort_order: Number(maxRow?.maxSort ?? -1) + 1,
                    deadline: dto.deadline ? new Date(`${dto.deadline}T00:00:00`) : null,
                    owner_user_id: dto.owner_user_id ?? null,
                    add_todo: dto.add_todo ?? YesNo.Yes,
                    todo_id: null,
                    is_completed: YesNo.No,
                    completed_time: null,
                    make_type: dto.step_type === StepType.Make ? (dto.make_type ?? null) : null,
                    supplier_note:
                        dto.step_type === StepType.Make ? (dto.supplier_note ?? null) : null,
                    status: CommonStatus.Normal,
                    create_time: now,
                    update_time: now,
                })
            );

            // 负责人+截止日期齐全时联动待办
            await this.syncStepTodo(step, production, dto.user_id);

            this.logger.info('生产步骤新增完成:', { step_id: step.step_id });
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'add_step',
                operationDesc: `生产订单「${production.production_no}」新增步骤「${dto.step_name}」`,
                operatorId: dto.user_id,
                targetType: 'production_step',
                targetId: step.step_id,
                targetName: dto.step_name,
                newValue: JSON.stringify({
                    step_name: dto.step_name,
                    step_type: dto.step_type,
                    sort_order: step.sort_order,
                }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('生产步骤新增失败:', error);
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'add_step',
                operationDesc: '新增生产步骤失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
            });
            return { result: 1, msg: '添加失败' };
        }
    }

    /**
     * 修改生产步骤(POST /production/step/update)
     * - 该步骤负责人或 admin 可操作;仅待生产/生产中状态且未完成步骤可修改
     * - 仅更新传入字段;待办随 add_todo/负责人/截止日期自动联动
     */
    async updateStep(dto: UpdateStepDto): Promise<ProductionOpResult> {
        try {
            const step = await this.stepRepository.findOne({
                where: { step_id: dto.step_id, status: CommonStatus.Normal },
            });
            if (!step) {
                return { result: 1, msg: '步骤不存在或已停用' };
            }
            const production = await this.productionRepository.findOne({
                where: { production_id: step.production_id, status: CommonStatus.Normal },
            });
            if (!production) {
                return { result: 1, msg: '生产订单不存在或已停用' };
            }

            // 权限:负责人或 admin
            const denyMsg = await checkAdmin(dto.user_id, '仅负责人或管理员可操作生产步骤');
            if (denyMsg && step.owner_user_id !== dto.user_id) {
                return { result: 1, msg: denyMsg };
            }

            if (!this.isStepEditableStatus(production.production_status)) {
                return { result: 1, msg: '当前阶段不可修改生产步骤' };
            }
            if (step.is_completed === YesNo.Yes) {
                return { result: 1, msg: '已完成步骤不可修改' };
            }

            // 仅更新传入字段
            step.step_name = dto.step_name ?? step.step_name;
            if (dto.deadline) {
                step.deadline = new Date(`${dto.deadline}T00:00:00`);
            }
            step.owner_user_id = dto.owner_user_id ?? step.owner_user_id;
            step.add_todo = dto.add_todo ?? step.add_todo;
            // 待办备注:传空字符串表示清空(存null)
            if (dto.todo_remark !== undefined) {
                step.todo_remark = dto.todo_remark || null;
            }
            if (step.step_type === StepType.Make) {
                step.make_type = dto.make_type ?? step.make_type;
                step.supplier_note = dto.supplier_note ?? step.supplier_note;
            }
            step.update_time = new Date();
            await this.stepRepository.save(step);

            // 待办联动
            await this.syncStepTodo(step, production, dto.user_id);

            this.logger.info('生产步骤修改完成:', { step_id: step.step_id });
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'update_step',
                operationDesc: `生产订单「${production.production_no}」修改步骤「${step.step_name}」`,
                operatorId: dto.user_id,
                targetType: 'production_step',
                targetId: step.step_id,
                targetName: step.step_name,
                newValue: JSON.stringify({
                    step_name: step.step_name,
                    deadline: dto.deadline,
                    owner_user_id: step.owner_user_id,
                    add_todo: step.add_todo,
                    make_type: step.make_type,
                    supplier_note: step.supplier_note,
                }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('生产步骤修改失败:', error);
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'update_step',
                operationDesc: '修改生产步骤失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
            });
            return { result: 1, msg: '修改失败' };
        }
    }

    /**
     * 完成生产步骤(POST /production/step/complete)
     * - 该步骤负责人或 admin 可操作;严格串行:前序步骤须全部完成
     * - 备料BOM步骤仅标记完成(零件出库统一在订单包装完成后手动执行);
     *   全部步骤完成自动进入检验阶段
     */
    async completeStep(dto: StepIdDto): Promise<ProductionOpResult> {
        try {
            const step = await this.stepRepository.findOne({
                where: { step_id: dto.step_id, status: CommonStatus.Normal },
            });
            if (!step) {
                return { result: 1, msg: '步骤不存在或已停用' };
            }
            const production = await this.productionRepository.findOne({
                where: { production_id: step.production_id, status: CommonStatus.Normal },
            });
            if (!production) {
                return { result: 1, msg: '生产订单不存在或已停用' };
            }

            // 权限:负责人或 admin
            const denyMsg = await checkAdmin(dto.user_id, '仅负责人或管理员可操作生产步骤');
            if (denyMsg && step.owner_user_id !== dto.user_id) {
                return { result: 1, msg: denyMsg };
            }

            if (
                production.production_status !== ProductionStatus.Pending &&
                production.production_status !== ProductionStatus.InProduction
            ) {
                return { result: 1, msg: '当前阶段不可完成生产步骤' };
            }
            // 幂等:已完成直接成功
            if (step.is_completed === YesNo.Yes) {
                return { result: 0, msg: 'success' };
            }

            // 严格串行:前序步骤须全部完成
            const prevUncompleted = await this.stepRepository
                .createQueryBuilder('step')
                .where('step.production_id = :pid', { pid: production.production_id })
                .andWhere('step.status = :status', { status: CommonStatus.Normal })
                .andWhere('step.sort_order < :sortOrder', { sortOrder: step.sort_order })
                .andWhere('step.is_completed = :uncompleted', { uncompleted: YesNo.No })
                .getCount();
            if (prevUncompleted > 0) {
                return { result: 1, msg: '前序步骤未全部完成,不可完成当前步骤' };
            }

            // 事务内完成步骤并推进订单状态
            await AppDataSource.transaction(async (manager) => {
                const now = new Date();
                await manager.update(
                    ProductionStep,
                    { step_id: step.step_id },
                    { is_completed: YesNo.Yes, completed_time: now, update_time: now }
                );

                // 关联待办自动完结
                if (step.todo_id) {
                    await manager.update(
                        Todo,
                        { todo_id: step.todo_id, status: CommonStatus.Normal },
                        { is_completed: YesNo.Yes, completed_time: now, update_time: now }
                    );
                }

                // 全部步骤完成 → 检验中;否则首步完成推进到生产中
                const remaining = await manager
                    .createQueryBuilder(ProductionStep, 'step')
                    .where('step.production_id = :pid', { pid: production.production_id })
                    .andWhere('step.status = :status', { status: CommonStatus.Normal })
                    .andWhere('step.is_completed = :uncompleted', { uncompleted: YesNo.No })
                    .getCount();
                const nextStatus =
                    remaining === 0 ? ProductionStatus.Inspecting : ProductionStatus.InProduction;
                await manager.update(
                    ProductionOrder,
                    { production_id: production.production_id },
                    { production_status: nextStatus, update_time: now }
                );
            });

            this.logger.info('生产步骤完成:', { step_id: step.step_id });
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'complete_step',
                operationDesc: `生产订单「${production.production_no}」完成步骤「${step.step_name}」`,
                operatorId: dto.user_id,
                targetType: 'production_step',
                targetId: step.step_id,
                targetName: step.step_name,
                newValue: JSON.stringify({ is_completed: YesNo.Yes }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('生产步骤完成失败:', error);
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'complete_step',
                operationDesc: '完成生产步骤失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
            });
            if (error instanceof BusinessError) {
                return { result: 1, msg: error.message };
            }
            return { result: 1, msg: '操作失败' };
        }
    }

    /**
     * 删除生产步骤(POST /production/step/delete)
     * - 仅 admin 可操作;仅待生产/生产中状态且未完成步骤可删除
     * - 软删除步骤及其补充零件/未完成待办,剩余步骤重新排序
     */
    async deleteStep(dto: StepIdDto): Promise<ProductionOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, '仅管理员可删除生产步骤');
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const step = await this.stepRepository.findOne({
                where: { step_id: dto.step_id, status: CommonStatus.Normal },
            });
            if (!step) {
                return { result: 1, msg: '步骤不存在或已停用' };
            }
            const production = await this.productionRepository.findOne({
                where: { production_id: step.production_id, status: CommonStatus.Normal },
            });
            if (!production) {
                return { result: 1, msg: '生产订单不存在或已停用' };
            }
            if (!this.isStepEditableStatus(production.production_status)) {
                return { result: 1, msg: '当前阶段不可删除生产步骤' };
            }
            if (step.is_completed === YesNo.Yes) {
                return { result: 1, msg: '已完成步骤不可删除' };
            }

            const now = new Date();
            await AppDataSource.transaction(async (manager) => {
                await manager.update(
                    ProductionStep,
                    { step_id: step.step_id },
                    { status: CommonStatus.Disabled, update_time: now }
                );
                await manager.update(
                    ProductionStepMaterial,
                    { step_id: step.step_id, status: CommonStatus.Normal },
                    { status: CommonStatus.Disabled, update_time: now }
                );
                // 未完成待办一并删除
                if (step.todo_id) {
                    await manager.update(
                        Todo,
                        {
                            todo_id: step.todo_id,
                            status: CommonStatus.Normal,
                            is_completed: YesNo.No,
                        },
                        { status: CommonStatus.Disabled, update_time: now }
                    );
                }
                // 剩余步骤重新排序
                const remaining = await manager.find(ProductionStep, {
                    where: { production_id: production.production_id, status: CommonStatus.Normal },
                    order: { sort_order: 'ASC' },
                });
                for (let i = 0; i < remaining.length; i++) {
                    if (remaining[i].sort_order !== i) {
                        await manager.update(
                            ProductionStep,
                            { step_id: remaining[i].step_id },
                            { sort_order: i, update_time: now }
                        );
                    }
                }
            });

            this.logger.info('生产步骤删除完成:', { step_id: step.step_id });
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'delete_step',
                operationDesc: `生产订单「${production.production_no}」删除步骤「${step.step_name}」`,
                operatorId: dto.user_id,
                targetType: 'production_step',
                targetId: step.step_id,
                targetName: step.step_name,
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('生产步骤删除失败:', error);
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'delete_step',
                operationDesc: '删除生产步骤失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
            });
            return { result: 1, msg: '删除失败' };
        }
    }

    // ============ 备料补充零件 ============

    /**
     * 新增备料补充零件(POST /production/step/material/add)
     * - 该步骤负责人或 admin 可操作;仅备料BOM步骤、未完成且订单处于待生产/生产中
     */
    async addStepMaterial(dto: AddMaterialDto): Promise<ProductionOpResult> {
        try {
            if (!dto.step_id) {
                return { result: 1, msg: '步骤ID不能为空' };
            }
            const step = await this.stepRepository.findOne({
                where: { step_id: dto.step_id, status: CommonStatus.Normal },
            });
            if (!step) {
                return { result: 1, msg: '步骤不存在或已停用' };
            }
            if (step.step_type !== StepType.Bom) {
                return { result: 1, msg: '仅备料BOM步骤可添加补充零件' };
            }
            const production = await this.productionRepository.findOne({
                where: { production_id: step.production_id, status: CommonStatus.Normal },
            });
            if (!production) {
                return { result: 1, msg: '生产订单不存在或已停用' };
            }

            // 权限:负责人或 admin
            const denyMsg = await checkAdmin(dto.user_id, '仅负责人或管理员可操作备料清单');
            if (denyMsg && step.owner_user_id !== dto.user_id) {
                return { result: 1, msg: denyMsg };
            }

            if (!this.isStepEditableStatus(production.production_status)) {
                return { result: 1, msg: '当前阶段不可修改备料清单' };
            }
            if (step.is_completed === YesNo.Yes) {
                return { result: 1, msg: '备料已完成,不可修改补充零件' };
            }

            // 校验零件规格存在
            const spec = await this.inventorySpecRepository.findOne({
                where: { spec_id: dto.spec_id, item_id: dto.item_id, status: CommonStatus.Normal },
            });
            if (!spec) {
                return { result: 1, msg: '零件规格不存在或已停用' };
            }

            const now = new Date();
            await this.stepMaterialRepository.save(
                this.stepMaterialRepository.create({
                    material_id: v7().replace(/-/g, ''),
                    step_id: step.step_id,
                    production_id: production.production_id,
                    item_id: dto.item_id,
                    spec_id: dto.spec_id,
                    quantity: dto.quantity,
                    status: CommonStatus.Normal,
                    create_time: now,
                    update_time: now,
                })
            );

            this.logger.info('备料补充零件新增完成:', {
                step_id: step.step_id,
                spec_id: dto.spec_id,
            });
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'add_step_material',
                operationDesc: `生产订单「${production.production_no}」备料新增补充零件`,
                operatorId: dto.user_id,
                targetType: 'production_step_material',
                targetId: step.step_id,
                targetName: step.step_name,
                newValue: JSON.stringify({
                    item_id: dto.item_id,
                    spec_id: dto.spec_id,
                    quantity: dto.quantity,
                }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('备料补充零件新增失败:', error);
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'add_step_material',
                operationDesc: '备料补充零件新增失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
            });
            return { result: 1, msg: '添加失败' };
        }
    }

    /**
     * 删除备料补充零件(POST /production/step/material/delete)
     * - 该步骤负责人或 admin 可操作;已出库(步骤完成)后不可删
     */
    async deleteStepMaterial(dto: MaterialIdDto): Promise<ProductionOpResult> {
        try {
            const material = await this.stepMaterialRepository.findOne({
                where: { material_id: dto.material_id, status: CommonStatus.Normal },
            });
            if (!material) {
                return { result: 1, msg: '补充零件不存在或已停用' };
            }
            const step = await this.stepRepository.findOne({
                where: { step_id: material.step_id, status: CommonStatus.Normal },
            });
            if (!step) {
                return { result: 1, msg: '步骤不存在或已停用' };
            }
            const production = await this.productionRepository.findOne({
                where: { production_id: material.production_id, status: CommonStatus.Normal },
            });
            if (!production) {
                return { result: 1, msg: '生产订单不存在或已停用' };
            }

            // 权限:负责人或 admin
            const denyMsg = await checkAdmin(dto.user_id, '仅负责人或管理员可操作备料清单');
            if (denyMsg && step.owner_user_id !== dto.user_id) {
                return { result: 1, msg: denyMsg };
            }

            if (!this.isStepEditableStatus(production.production_status)) {
                return { result: 1, msg: '当前阶段不可修改备料清单' };
            }
            if (step.is_completed === YesNo.Yes) {
                return { result: 1, msg: '备料已完成,不可修改补充零件' };
            }

            await this.stepMaterialRepository.update(
                { material_id: dto.material_id },
                { status: CommonStatus.Disabled, update_time: new Date() }
            );
            this.logger.info('备料补充零件删除完成:', { material_id: dto.material_id });
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'delete_step_material',
                operationDesc: `生产订单「${production.production_no}」备料删除补充零件`,
                operatorId: dto.user_id,
                targetType: 'production_step_material',
                targetId: material.material_id,
                targetName: step.step_name,
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('备料补充零件删除失败:', error);
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'delete_step_material',
                operationDesc: '备料补充零件删除失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
            });
            return { result: 1, msg: '删除失败' };
        }
    }

    // ============ 检验/包装阶段设置 ============

    /**
     * 设置检验/包装阶段属性(POST /production/phase/update)
     * - 仅 admin 可操作;检验/包装各作为整阶段设置一份(挂在生产订单上),检验项不单独设置
     * - 可编辑窗口:检验阶段设置到检验中为止,包装阶段设置到包装中为止
     *   (阶段完成后待办已自动完结,不再允许修改;进入阶段前可提前配置)
     * - 仅更新传入字段;负责人与待办备注传空字符串表示清空
     * - 开启待办且负责人+截止日期齐全时自动联动待办(标题:产品名称-工单编号-检验/包装,
     *   阶段完成时自动完结),联动失败仅记录日志不影响主流程
     *
     * @param dto 生产订单ID、目标阶段与阶段属性
     */
    async updatePhaseSetting(dto: UpdatePhaseSettingDto): Promise<ProductionOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, '仅管理员可设置阶段属性');
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const production = await this.productionRepository.findOne({
                where: { production_id: dto.production_id, status: CommonStatus.Normal },
            });
            if (!production) {
                return { result: 1, msg: '生产订单不存在或已停用' };
            }

            const isInspection = dto.phase === ProductionPhase.Inspection;
            const phaseName = isInspection ? '检验' : '包装';
            // 阶段设置可编辑窗口:检验到检验中为止,包装到包装中为止
            const allowedStatuses = isInspection
                ? [
                      ProductionStatus.Pending,
                      ProductionStatus.InProduction,
                      ProductionStatus.Inspecting,
                  ]
                : [
                      ProductionStatus.Pending,
                      ProductionStatus.InProduction,
                      ProductionStatus.Inspecting,
                      ProductionStatus.Packaging,
                  ];
            if (!allowedStatuses.includes(production.production_status)) {
                return { result: 1, msg: `${phaseName}阶段已结束,不可再修改${phaseName}设置` };
            }

            // 仅收集传入字段(owner_user_id/待办备注传空字符串表示清空)
            const setting: {
                deadline?: Date;
                owner_user_id?: string | null;
                add_todo?: number;
                todo_remark?: string | null;
            } = {};
            if (dto.deadline) {
                setting.deadline = new Date(`${dto.deadline}T00:00:00`);
            }
            if (dto.owner_user_id !== undefined) {
                setting.owner_user_id = dto.owner_user_id || null;
            }
            if (dto.add_todo !== undefined) {
                setting.add_todo = dto.add_todo;
            }
            if (dto.todo_remark !== undefined) {
                setting.todo_remark = dto.todo_remark || null;
            }
            if (Object.keys(setting).length === 0) {
                return { result: 1, msg: '未指定任何要修改的字段' };
            }

            // 映射到生产订单对应阶段字段
            const fields = isInspection
                ? ({
                      deadline: 'inspection_deadline',
                      owner_user_id: 'inspection_owner_user_id',
                      add_todo: 'inspection_add_todo',
                      todo_remark: 'inspection_todo_remark',
                  } as const)
                : ({
                      deadline: 'package_deadline',
                      owner_user_id: 'package_owner_user_id',
                      add_todo: 'package_add_todo',
                      todo_remark: 'package_todo_remark',
                  } as const);
            const patch: Partial<ProductionOrder> = { update_time: new Date() };
            if (setting.deadline !== undefined) {
                patch[fields.deadline] = setting.deadline;
            }
            if (setting.owner_user_id !== undefined) {
                patch[fields.owner_user_id] = setting.owner_user_id;
            }
            if (setting.add_todo !== undefined) {
                patch[fields.add_todo] = setting.add_todo;
            }
            if (setting.todo_remark !== undefined) {
                patch[fields.todo_remark] = setting.todo_remark;
            }
            await this.productionRepository.update(
                { production_id: production.production_id },
                patch
            );
            this.logger.info('阶段设置修改完成:', {
                production_id: production.production_id,
                phase: dto.phase,
                fields: Object.keys(setting),
            });

            // 重新读取后联动阶段待办
            const updated = await this.productionRepository.findOne({
                where: { production_id: production.production_id },
            });
            if (updated) {
                await this.syncPhaseTodo(updated, dto.phase, dto.user_id);
            }

            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'update_phase_setting',
                operationDesc: `生产订单「${production.production_no}」修改${phaseName}阶段设置(${Object.keys(setting).join(',')})`,
                operatorId: dto.user_id,
                targetType: 'production_order',
                targetId: production.production_id,
                targetName: production.production_no,
                oldValue: JSON.stringify({
                    deadline: isInspection
                        ? production.inspection_deadline
                        : production.package_deadline,
                    owner_user_id: isInspection
                        ? production.inspection_owner_user_id
                        : production.package_owner_user_id,
                    add_todo: isInspection
                        ? production.inspection_add_todo
                        : production.package_add_todo,
                    todo_remark: isInspection
                        ? production.inspection_todo_remark
                        : production.package_todo_remark,
                }),
                newValue: JSON.stringify(setting),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('阶段设置修改失败:', error);
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'update_phase_setting',
                operationDesc: '修改阶段设置失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetId: dto.production_id,
            });
            return { result: 1, msg: '保存失败' };
        }
    }

    /**
     * 待办完成联动完成检验/包装阶段(待办中心完成待办时由 TodoService 联动调用)
     * - 检验阶段待办完成:全部检验项置为合格后完成检验(进入包装),
     *   与生产订单侧完成检验不同,此处无需预先逐项判定,以负责人在待办中勾选完成为准
     * - 包装阶段待办完成:直接完成包装(进入待出库,材料出库仍随订单出库统一执行)
     * - 同步置完成本待办(与步骤联动 completeStep 行为一致)
     * - 幂等:阶段已经由生产订单侧完成时不再重复推进,仅补置待办完成
     * - 订单已取消或尚未进入对应阶段时拦截,待办保持未完成;取消完成不回退阶段(不可逆)
     *
     * @param dto 操作人与待办ID
     * @returns 未关联检验/包装阶段的生产订单时返回 null(调用方继续原有流程);
     *          否则返回操作结果,phase_name 为联动完成的阶段名(检验/包装)
     */
    async completePhaseByTodo(
        dto: PhaseTodoCompleteDto
    ): Promise<(ProductionOpResult & { phase_name: string }) | null> {
        try {
            // 1. 查找该待办关联的生产订单与阶段(检验/包装)
            const production =
                (await this.productionRepository.findOne({
                    where: { inspection_todo_id: dto.todo_id, status: CommonStatus.Normal },
                })) ??
                (await this.productionRepository.findOne({
                    where: { package_todo_id: dto.todo_id, status: CommonStatus.Normal },
                }));
            if (!production) {
                return null;
            }
            const isInspection = production.inspection_todo_id === dto.todo_id;
            const phaseName = isInspection ? '检验' : '包装';
            // 阶段所在状态:检验-检验中,包装-包装中
            const phaseStatus = isInspection
                ? ProductionStatus.Inspecting
                : ProductionStatus.Packaging;

            // 2. 状态校验:已取消拦截;尚未进入阶段拦截;阶段已推进时幂等(仅补置待办完成)
            if (production.production_status === ProductionStatus.Cancelled) {
                return {
                    result: 1,
                    msg: `生产订单「${production.production_no}」已取消,${phaseName}待办不可完成`,
                    phase_name: phaseName,
                };
            }
            const now = new Date();
            if (production.production_status !== phaseStatus) {
                if (production.production_status > phaseStatus) {
                    // 阶段已由生产订单侧完成:幂等跳过,仅同步置完成本待办
                    this.logger.info('待办完成时阶段已推进,幂等跳过:', {
                        todo_id: dto.todo_id,
                        production_id: production.production_id,
                        production_status: production.production_status,
                    });
                } else {
                    return {
                        result: 1,
                        msg: `生产订单「${production.production_no}」尚未进入${phaseName}阶段,${phaseName}待办暂不可完成`,
                        phase_name: phaseName,
                    };
                }
            } else if (isInspection) {
                // 3. 检验待办完成:全部检验项置为合格,事务内完成检验进入包装
                await AppDataSource.transaction(async (manager) => {
                    await manager.update(
                        ProductionInspection,
                        { production_id: production.production_id, status: CommonStatus.Normal },
                        { is_passed: InspectResult.Passed, update_time: now }
                    );
                    await manager.update(
                        ProductionOrder,
                        { production_id: production.production_id },
                        {
                            production_status: ProductionStatus.Packaging,
                            inspection_completed_time: now,
                            update_time: now,
                        }
                    );
                });
                this.logger.info('待办完成联动检验完成:', {
                    todo_id: dto.todo_id,
                    production_id: production.production_id,
                });
                await recordOperation({
                    operationType: 'PRODUCTION',
                    operationCode: 'complete_inspection',
                    operationDesc: `待办联动:生产订单「${production.production_no}」完成检验(检验项全部置为合格)`,
                    operatorId: dto.user_id,
                    targetType: 'production_order',
                    targetId: production.production_id,
                    targetName: production.production_no,
                    newValue: JSON.stringify({
                        production_status: ProductionStatus.Packaging,
                        inspection_all_passed: true,
                    }),
                });
            } else {
                // 4. 包装待办完成:直接完成包装进入待出库(材料出库随订单出库统一执行)
                await this.productionRepository.update(
                    { production_id: production.production_id },
                    {
                        production_status: ProductionStatus.AwaitShip,
                        package_completed_time: now,
                        update_time: now,
                    }
                );
                this.logger.info('待办完成联动包装完成:', {
                    todo_id: dto.todo_id,
                    production_id: production.production_id,
                });
                await recordOperation({
                    operationType: 'PRODUCTION',
                    operationCode: 'complete_package',
                    operationDesc: `待办联动:生产订单「${production.production_no}」完成包装`,
                    operatorId: dto.user_id,
                    targetType: 'production_order',
                    targetId: production.production_id,
                    targetName: production.production_no,
                    newValue: JSON.stringify({ production_status: ProductionStatus.AwaitShip }),
                });
            }

            // 5. 同步置完成本待办(幂等路径与联动路径统一在此处理)
            await this.todoRepository.update(
                { todo_id: dto.todo_id, status: CommonStatus.Normal },
                { is_completed: YesNo.Yes, completed_time: now, update_time: now }
            );
            return { result: 0, msg: 'success', phase_name: phaseName };
        } catch (error) {
            this.logger.error('待办完成联动阶段失败:', {
                todo_id: dto.todo_id,
                error: (error as Error).message,
            });
            return {
                result: 1,
                msg: '联动完成生产阶段失败',
                phase_name: '阶段',
            };
        }
    }

    // ============ 检验 ============

    /**
     * 修改检验项(POST /production/inspection/update)
     * - 仅 admin 可操作;仅检验中状态可修改(判定合格/不合格、判定基准、备注)
     */
    async updateInspection(dto: UpdateInspectionDto): Promise<ProductionOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, '仅管理员可进行检验判定');
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const inspection = await this.inspectionRepository.findOne({
                where: { inspection_id: dto.inspection_id, status: CommonStatus.Normal },
            });
            if (!inspection) {
                return { result: 1, msg: '检验项不存在或已停用' };
            }
            const production = await this.productionRepository.findOne({
                where: { production_id: inspection.production_id, status: CommonStatus.Normal },
            });
            if (!production || production.production_status !== ProductionStatus.Inspecting) {
                return { result: 1, msg: '仅检验中状态可修改检验项' };
            }

            await this.inspectionRepository.update(
                { inspection_id: dto.inspection_id },
                {
                    item_name: dto.item_name ?? inspection.item_name,
                    criteria: dto.criteria ?? inspection.criteria,
                    is_passed: dto.is_passed ?? inspection.is_passed,
                    remark: dto.remark ?? inspection.remark,
                    update_time: new Date(),
                }
            );
            this.logger.info('检验项修改完成:', { inspection_id: dto.inspection_id });
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'update_inspection',
                operationDesc: `生产订单「${production.production_no}」修改检验项「${inspection.item_name}」`,
                operatorId: dto.user_id,
                targetType: 'production_inspection',
                targetId: inspection.inspection_id,
                targetName: inspection.item_name,
                oldValue: JSON.stringify({
                    is_passed: inspection.is_passed,
                    criteria: inspection.criteria,
                    remark: inspection.remark,
                }),
                newValue: JSON.stringify({
                    item_name: dto.item_name ?? inspection.item_name,
                    criteria: dto.criteria ?? inspection.criteria,
                    is_passed: dto.is_passed ?? inspection.is_passed,
                    remark: dto.remark ?? inspection.remark,
                }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('检验项修改失败:', error);
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'update_inspection',
                operationDesc: '修改检验项失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
            });
            return { result: 1, msg: '修改失败' };
        }
    }

    /**
     * 新增检验项(POST /production/inspection/add)
     * - 仅 admin 可操作;仅检验中状态可添加
     */
    async addInspection(dto: AddInspectionDto): Promise<ProductionOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, '仅管理员可维护检验项');
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const production = await this.productionRepository.findOne({
                where: { production_id: dto.production_id, status: CommonStatus.Normal },
            });
            if (!production || production.production_status !== ProductionStatus.Inspecting) {
                return { result: 1, msg: '仅检验中状态可添加检验项' };
            }

            const maxRow = await this.inspectionRepository
                .createQueryBuilder('insp')
                .select('MAX(insp.sort_order)', 'maxSort')
                .where('insp.production_id = :pid AND insp.status = :status', {
                    pid: production.production_id,
                    status: CommonStatus.Normal,
                })
                .getRawOne<{ maxSort: number }>();
            const now = new Date();
            await this.inspectionRepository.save(
                this.inspectionRepository.create({
                    inspection_id: v7().replace(/-/g, ''),
                    production_id: production.production_id,
                    item_name: dto.item_name,
                    criteria: dto.criteria ?? null,
                    is_passed: YesNo.No,
                    remark: null,
                    sort_order: Number(maxRow?.maxSort ?? -1) + 1,
                    status: CommonStatus.Normal,
                    create_time: now,
                    update_time: now,
                })
            );

            this.logger.info('检验项新增完成:', { production_id: production.production_id });
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'add_inspection',
                operationDesc: `生产订单「${production.production_no}」新增检验项「${dto.item_name}」`,
                operatorId: dto.user_id,
                targetType: 'production_inspection',
                targetId: production.production_id,
                targetName: production.production_no,
                newValue: JSON.stringify({ item_name: dto.item_name, criteria: dto.criteria }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('检验项新增失败:', error);
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'add_inspection',
                operationDesc: '检验项新增失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
            });
            return { result: 1, msg: '添加失败' };
        }
    }

    /**
     * 删除检验项(POST /production/inspection/delete)
     * - 仅 admin 可操作;仅检验中状态可删除
     */
    async deleteInspection(dto: InspectionActionDto): Promise<ProductionOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, '仅管理员可维护检验项');
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }
            if (!dto.inspection_id) {
                return { result: 1, msg: '检验项ID不能为空' };
            }

            const inspection = await this.inspectionRepository.findOne({
                where: { inspection_id: dto.inspection_id, status: CommonStatus.Normal },
            });
            if (!inspection) {
                return { result: 1, msg: '检验项不存在或已停用' };
            }
            const production = await this.productionRepository.findOne({
                where: { production_id: inspection.production_id, status: CommonStatus.Normal },
            });
            if (!production || production.production_status !== ProductionStatus.Inspecting) {
                return { result: 1, msg: '仅检验中状态可删除检验项' };
            }

            await this.inspectionRepository.update(
                { inspection_id: dto.inspection_id },
                { status: CommonStatus.Disabled, update_time: new Date() }
            );
            this.logger.info('检验项删除完成:', { inspection_id: dto.inspection_id });
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'delete_inspection',
                operationDesc: `生产订单「${production.production_no}」删除检验项「${inspection.item_name}」`,
                operatorId: dto.user_id,
                targetType: 'production_inspection',
                targetId: inspection.inspection_id,
                targetName: inspection.item_name,
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('检验项删除失败:', error);
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'delete_inspection',
                operationDesc: '删除检验项失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
            });
            return { result: 1, msg: '删除失败' };
        }
    }

    /**
     * 完成检验(POST /production/inspection/complete)
     * - 仅 admin 可操作;须至少一个检验项且全部合格,否则拦截(可修改判定后重新提交)
     * - 完成后进入包装阶段
     */
    async completeInspection(dto: InspectionActionDto): Promise<ProductionOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, '仅管理员可完成检验');
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }
            if (!dto.production_id) {
                return { result: 1, msg: '生产订单ID不能为空' };
            }

            const production = await this.productionRepository.findOne({
                where: { production_id: dto.production_id, status: CommonStatus.Normal },
            });
            if (!production || production.production_status !== ProductionStatus.Inspecting) {
                return { result: 1, msg: '仅检验中状态可完成检验' };
            }

            // 校验:至少一项且全部合格
            const items = await this.inspectionRepository.find({
                where: { production_id: production.production_id, status: CommonStatus.Normal },
            });
            if (items.length === 0) {
                return { result: 1, msg: '请先添加检验项' };
            }
            const unpassed = items.filter((item) => item.is_passed !== YesNo.Yes);
            if (unpassed.length) {
                const names = unpassed
                    .filter((item) => item.is_passed === 3)
                    .map((item) => item.item_name);
                return {
                    result: 1,
                    msg: names.length
                        ? `检验项「${names.join('、')}」不合格,须全部合格后才能完成检验`
                        : '存在未判定检验项,请先完成全部判定',
                };
            }

            const now = new Date();
            await this.productionRepository.update(
                { production_id: production.production_id },
                {
                    production_status: ProductionStatus.Packaging,
                    inspection_completed_time: now,
                    update_time: now,
                }
            );
            // 检验阶段待办自动完结(未完成时)
            if (production.inspection_todo_id) {
                await this.todoRepository.update(
                    {
                        todo_id: production.inspection_todo_id,
                        status: CommonStatus.Normal,
                        is_completed: YesNo.No,
                    },
                    { is_completed: YesNo.Yes, completed_time: now, update_time: now }
                );
            }
            this.logger.info('检验完成:', { production_id: production.production_id });
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'complete_inspection',
                operationDesc: `生产订单「${production.production_no}」完成检验(${items.length}项全部合格)`,
                operatorId: dto.user_id,
                targetType: 'production_order',
                targetId: production.production_id,
                targetName: production.production_no,
                newValue: JSON.stringify({ production_status: ProductionStatus.Packaging }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('完成检验失败:', error);
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'complete_inspection',
                operationDesc: '完成检验失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
            });
            return { result: 1, msg: '操作失败' };
        }
    }

    // ============ 包装 ============

    /**
     * 新增包装材料(POST /production/package/material/add)
     * - 仅 admin 可操作;仅包装中状态可添加
     */
    async addPackageMaterial(dto: AddMaterialDto): Promise<ProductionOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, '仅管理员可维护包装材料');
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }
            if (!dto.production_id) {
                return { result: 1, msg: '生产订单ID不能为空' };
            }

            const production = await this.productionRepository.findOne({
                where: { production_id: dto.production_id, status: CommonStatus.Normal },
            });
            if (!production || production.production_status !== ProductionStatus.Packaging) {
                return { result: 1, msg: '仅包装中状态可添加包装材料' };
            }

            const spec = await this.inventorySpecRepository.findOne({
                where: { spec_id: dto.spec_id, item_id: dto.item_id, status: CommonStatus.Normal },
            });
            if (!spec) {
                return { result: 1, msg: '零件规格不存在或已停用' };
            }

            const now = new Date();
            await this.packageMaterialRepository.save(
                this.packageMaterialRepository.create({
                    material_id: v7().replace(/-/g, ''),
                    production_id: production.production_id,
                    item_id: dto.item_id,
                    spec_id: dto.spec_id,
                    quantity: dto.quantity,
                    status: CommonStatus.Normal,
                    create_time: now,
                    update_time: now,
                })
            );

            this.logger.info('包装材料新增完成:', { production_id: production.production_id });
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'add_package_material',
                operationDesc: `生产订单「${production.production_no}」新增包装材料`,
                operatorId: dto.user_id,
                targetType: 'production_package_material',
                targetId: production.production_id,
                targetName: production.production_no,
                newValue: JSON.stringify({
                    item_id: dto.item_id,
                    spec_id: dto.spec_id,
                    quantity: dto.quantity,
                }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('包装材料新增失败:', error);
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'add_package_material',
                operationDesc: '包装材料新增失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
            });
            return { result: 1, msg: '添加失败' };
        }
    }

    /**
     * 删除包装材料(POST /production/package/material/delete)
     * - 仅 admin 可操作;仅包装中状态可删除
     */
    async deletePackageMaterial(dto: MaterialIdDto): Promise<ProductionOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, '仅管理员可维护包装材料');
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const material = await this.packageMaterialRepository.findOne({
                where: { material_id: dto.material_id, status: CommonStatus.Normal },
            });
            if (!material) {
                return { result: 1, msg: '包装材料不存在或已停用' };
            }
            const production = await this.productionRepository.findOne({
                where: { production_id: material.production_id, status: CommonStatus.Normal },
            });
            if (!production || production.production_status !== ProductionStatus.Packaging) {
                return { result: 1, msg: '仅包装中状态可删除包装材料' };
            }

            await this.packageMaterialRepository.update(
                { material_id: dto.material_id },
                { status: CommonStatus.Disabled, update_time: new Date() }
            );
            this.logger.info('包装材料删除完成:', { material_id: dto.material_id });
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'delete_package_material',
                operationDesc: `生产订单「${production.production_no}」删除包装材料`,
                operatorId: dto.user_id,
                targetType: 'production_package_material',
                targetId: material.material_id,
                targetName: production.production_no,
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('包装材料删除失败:', error);
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'delete_package_material',
                operationDesc: '包装材料删除失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
            });
            return { result: 1, msg: '删除失败' };
        }
    }

    /**
     * 完成包装(POST /production/package/complete)
     * - 仅 admin 可操作;仅标记包装完成(包装材料与 BOM 零件随订单出库统一手动执行)
     * - 完成后进入待出库,由订单侧手动执行出库后变为已出库
     */
    async completePackage(dto: CompletePackageDto): Promise<ProductionOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, '仅管理员可完成包装');
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const production = await this.productionRepository.findOne({
                where: { production_id: dto.production_id, status: CommonStatus.Normal },
            });
            if (!production || production.production_status !== ProductionStatus.Packaging) {
                return { result: 1, msg: '仅包装中状态可完成包装' };
            }

            const now = new Date();
            await this.productionRepository.update(
                { production_id: production.production_id },
                {
                    production_status: ProductionStatus.AwaitShip,
                    package_completed_time: now,
                    update_time: now,
                }
            );
            // 包装阶段待办自动完结(未完成时)
            if (production.package_todo_id) {
                await this.todoRepository.update(
                    {
                        todo_id: production.package_todo_id,
                        status: CommonStatus.Normal,
                        is_completed: YesNo.No,
                    },
                    { is_completed: YesNo.Yes, completed_time: now, update_time: now }
                );
            }
            this.logger.info('包装完成:', { production_id: production.production_id });
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'complete_package',
                operationDesc: `生产订单「${production.production_no}」完成包装`,
                operatorId: dto.user_id,
                targetType: 'production_order',
                targetId: production.production_id,
                targetName: production.production_no,
                newValue: JSON.stringify({ production_status: ProductionStatus.AwaitShip }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('完成包装失败:', error);
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'complete_package',
                operationDesc: '完成包装失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
            });
            if (error instanceof BusinessError) {
                return { result: 1, msg: error.message };
            }
            return { result: 1, msg: '操作失败' };
        }
    }

    // ============ 订单出库 ============

    /**
     * 生产订单出库(POST /production/stockOut)
     * - 仅 admin 可操作;仅 5-待出库 状态可出库
     * - items 为「零件+规格+仓库(可空=未分配)」明细,前端按各仓库存分配后提交,
     *   与批量出库一致:同规格合并校验、库存不足整单拦截
     * - 出库成功后生产订单 5-待出库 变为 6-已出库
     */
    async stockOutOrder(dto: ProductionStockOutDto): Promise<ProductionOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, '仅管理员可执行订单出库');
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const production = await this.productionRepository.findOne({
                where: { production_id: dto.production_id, status: CommonStatus.Normal },
            });
            if (!production) {
                return { result: 1, msg: '生产订单不存在或已停用' };
            }
            if (production.production_status !== ProductionStatus.AwaitShip) {
                return { result: 1, msg: '仅待出库状态可执行订单出库' };
            }

            // 按明细出库(stockOutBatch 校验零件/规格/库存,自身事务原子)
            const outResult = await stockService.stockOutBatch({
                items: dto.items.map((item) => ({
                    item_id: item.item_id,
                    spec_id: item.spec_id,
                    quantity: item.quantity,
                    warehouse_id: item.warehouse_id,
                })),
                date: dto.date ?? dayjs().format('YYYY-MM-DD'),
                remark: `生产订单出库 ${production.production_no}`,
            });
            if (outResult.result !== 0) {
                return { result: 1, msg: outResult.msg || '订单出库失败' };
            }

            const now = new Date();
            await this.productionRepository.update(
                { production_id: production.production_id },
                { production_status: ProductionStatus.Shipped, update_time: now }
            );
            this.logger.info('生产订单出库完成:', {
                production_id: production.production_id,
                items: dto.items.length,
            });
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'stock_out_production',
                operationDesc: `生产订单「${production.production_no}」出库(${dto.items.length} 条明细)`,
                operatorId: dto.user_id,
                targetType: 'production_order',
                targetId: production.production_id,
                targetName: production.production_no,
                newValue: JSON.stringify({ production_status: ProductionStatus.Shipped }),
            });
            return { result: 0, msg: '出库成功' };
        } catch (error) {
            this.logger.error('生产订单出库失败:', error);
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'stock_out_production',
                operationDesc: '生产订单出库失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetId: dto.production_id,
            });
            if (error instanceof BusinessError) {
                return { result: 1, msg: error.message };
            }
            return { result: 1, msg: '出库失败' };
        }
    }

    // ============ 发货 ============

    /**
     * 销售订单发货(POST /production/ship)
     * - 仅 admin 可操作;操作在销售订单侧,发货单号+图片存销售订单
     * - 校验:订单未完成;关联的全部生产订单为 6-已出库(无生产订单可直接发货)
     * - 事务内:销售订单置 2-已发货并落发货字段(生产订单状态由出库操作推进)
     */
    async ship(dto: ShipOrderDto): Promise<ProductionOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, '仅管理员可执行发货');
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const order = await this.salesOrderRepository.findOne({
                where: { order_id: dto.order_id, status: CommonStatus.Normal },
            });
            if (!order) {
                return { result: 1, msg: '销售订单不存在或已停用' };
            }
            if (order.order_status !== OrderStatus.PendingDelivery) {
                return { result: 1, msg: '仅未完成状态的销售订单可发货' };
            }

            // 校验关联生产订单全部已出库
            const productions = await this.productionRepository.find({
                where: { sales_order_id: order.order_id, status: CommonStatus.Normal },
            });
            const activeProductions = productions.filter(
                (p) => p.production_status !== ProductionStatus.Cancelled
            );
            const notReady = activeProductions.filter(
                (p) => p.production_status !== ProductionStatus.Shipped
            );
            if (notReady.length) {
                const noList = notReady.map((p) => p.production_no).join('、');
                return { result: 1, msg: `生产订单「${noList}」尚未完成出库,不可发货` };
            }

            // 事务内回写订单发货信息
            await AppDataSource.transaction(async (manager) => {
                const now = new Date();
                await manager.update(
                    SalesOrder,
                    { order_id: order.order_id },
                    {
                        shipment_no: dto.shipment_no,
                        shipment_images: dto.shipment_images,
                        shipment_time: now,
                        order_status: OrderStatus.Delivered,
                        update_time: now,
                    }
                );
            });

            this.logger.info('销售订单发货完成:', {
                order_id: order.order_id,
                shipment_no: dto.shipment_no,
            });
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'ship_order',
                operationDesc: `销售订单「${order.order_no}」发货,单号 ${dto.shipment_no}`,
                operatorId: dto.user_id,
                targetType: 'sales_order',
                targetId: order.order_id,
                targetName: order.order_no,
                oldValue: JSON.stringify({ order_status: order.order_status }),
                newValue: JSON.stringify({
                    order_status: OrderStatus.Delivered,
                    shipment_no: dto.shipment_no,
                    shipment_images: dto.shipment_images,
                }),
            });
            return { result: 0, msg: '发货成功' };
        } catch (error) {
            this.logger.error('销售订单发货失败:', error);
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'ship_order',
                operationDesc: '销售订单发货失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
            });
            if (error instanceof BusinessError) {
                return { result: 1, msg: error.message };
            }
            return { result: 1, msg: '发货失败' };
        }
    }

    // ============ 私有方法 ============

    /**
     * 判断当前订单状态是否允许调整步骤(待生产/生产中)
     */
    private isStepEditableStatus(productionStatus: number): boolean {
        return (
            productionStatus === ProductionStatus.Pending ||
            productionStatus === ProductionStatus.InProduction
        );
    }

    /**
     * 解析模板:指定ID时校验存在;未指定时取默认模板(is_default=2)
     * 返回模板对象或错误文案
     */
    private async resolveTemplate(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        repository: any,
        templateId: string | undefined,
        label: string
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ): Promise<any | string> {
        if (templateId) {
            const template = await repository.findOne({
                where: { template_id: templateId, status: CommonStatus.Normal },
            });
            if (!template) {
                return `${label}不存在或已停用`;
            }
            return template;
        }
        const defaultTemplate = await repository.findOne({
            where: { is_default: YesNo.Yes, status: CommonStatus.Normal },
        });
        if (!defaultTemplate) {
            return `未找到默认${label},请指定${label}`;
        }
        return defaultTemplate;
    }

    /**
     * 组装步骤待办标题:产品名称-生产工单编号-步骤名称
     * 产品名称取订单首个产品行;待办标题上限100字符,超长时截断产品名称部分,保证工单编号与步骤名称完整
     */
    private async buildStepTodoTitle(
        production: ProductionOrder,
        stepName: string
    ): Promise<string> {
        const firstItem = await this.itemRepository.findOne({
            where: { production_id: production.production_id, status: CommonStatus.Normal },
            order: { create_time: 'ASC' },
        });
        const productName = firstItem?.product_name ?? '产品';
        const suffix = `-${production.production_no}-${stepName}`;
        if (productName.length + suffix.length <= 100) {
            return `${productName}${suffix}`;
        }
        return `${productName.slice(0, Math.max(0, 100 - suffix.length))}${suffix}`.slice(0, 100);
    }

    /**
     * 通用待办联动:add_todo=2 且负责人+截止日期齐全时创建/更新待办,关闭时删除未完成待办
     * 已关联待办时更新标题/备注/截止日期并重置执行人;新建待办后通过回调回写关联ID
     * 联动失败仅记录日志,不影响调用方主流程
     */
    private async syncLinkedTodo(params: LinkedTodoParams): Promise<void> {
        try {
            const wantTodo =
                params.addTodo === YesNo.Yes && !!params.ownerUserId && !!params.deadline;

            if (wantTodo) {
                const deadline = params.deadline as Date;
                // 已关联待办:更新标题/备注/截止日期并重置执行人
                if (params.todoId) {
                    const todo = await this.todoRepository.findOne({
                        where: { todo_id: params.todoId, status: CommonStatus.Normal },
                    });
                    if (todo) {
                        const now = new Date();
                        await this.todoRepository.update(todo.todo_id, {
                            title: params.title,
                            deadline,
                            remark: params.remark,
                            update_time: now,
                        });
                        await this.todoExecutorRepository.delete({ todo_id: todo.todo_id });
                        await this.todoExecutorRepository.save(
                            this.todoExecutorRepository.create({
                                relation_id: v7().replace(/-/g, ''),
                                todo_id: todo.todo_id,
                                user_id: params.ownerUserId as string,
                                create_time: now,
                                update_time: now,
                            })
                        );
                        return;
                    }
                }

                // 创建新待办并回写关联ID
                const now = new Date();
                const todoId = v7().replace(/-/g, '');
                await this.todoRepository.save(
                    this.todoRepository.create({
                        todo_id: todoId,
                        title: params.title,
                        type_id: null,
                        priority: 1,
                        deadline,
                        is_completed: YesNo.No,
                        completed_time: null,
                        attachments: null,
                        remark: params.remark,
                        user_id: params.operatorId,
                        status: CommonStatus.Normal,
                        create_time: now,
                        update_time: now,
                    })
                );
                await this.todoExecutorRepository.save(
                    this.todoExecutorRepository.create({
                        relation_id: v7().replace(/-/g, ''),
                        todo_id: todoId,
                        user_id: params.ownerUserId as string,
                        create_time: now,
                        update_time: now,
                    })
                );
                await params.onTodoIdChange(todoId);
            } else if (params.todoId) {
                // 关闭添加待办:未完成待办删除,已完成保留
                const todo = await this.todoRepository.findOne({
                    where: { todo_id: params.todoId, status: CommonStatus.Normal },
                });
                if (todo && todo.is_completed === YesNo.No) {
                    await this.todoRepository.update(todo.todo_id, {
                        status: CommonStatus.Disabled,
                        update_time: new Date(),
                    });
                }
                await params.onTodoIdChange(null);
            }
        } catch (error) {
            this.logger.error('待办联动失败:', {
                title: params.title,
                error: (error as Error).message,
            });
        }
    }

    /**
     * 步骤待办联动:add_todo=2 且负责人+截止日期齐全时创建/更新待办,关闭时删除未完成待办
     * 待办标题格式:产品名称-生产工单编号-步骤名称;备注取步骤todo_remark(未填时用默认文案)
     */
    private async syncStepTodo(
        step: ProductionStep,
        production: ProductionOrder,
        operatorId: string
    ): Promise<void> {
        const title = await this.buildStepTodoTitle(production, step.step_name);
        await this.syncLinkedTodo({
            todoId: step.todo_id,
            addTodo: step.add_todo,
            ownerUserId: step.owner_user_id,
            deadline: step.deadline,
            title,
            remark: step.todo_remark || '生产订单自动生成',
            operatorId,
            onTodoIdChange: async (todoId) => {
                await this.stepRepository.update(
                    { step_id: step.step_id },
                    { todo_id: todoId, update_time: new Date() }
                );
            },
        });
    }

    /**
     * 检验/包装阶段待办联动:阶段设置开启待办且负责人+截止日期齐全时创建/更新待办,
     * 关闭时删除未完成待办;待办标题格式:产品名称-生产工单编号-检验/包装
     */
    private async syncPhaseTodo(
        production: ProductionOrder,
        phase: ProductionPhase,
        operatorId: string
    ): Promise<void> {
        const isInspection = phase === ProductionPhase.Inspection;
        const phaseName = isInspection ? '检验' : '包装';
        const title = await this.buildStepTodoTitle(production, phaseName);
        await this.syncLinkedTodo({
            todoId: isInspection ? production.inspection_todo_id : production.package_todo_id,
            addTodo: isInspection ? production.inspection_add_todo : production.package_add_todo,
            ownerUserId: isInspection
                ? production.inspection_owner_user_id
                : production.package_owner_user_id,
            deadline: isInspection ? production.inspection_deadline : production.package_deadline,
            title,
            remark:
                (isInspection
                    ? production.inspection_todo_remark
                    : production.package_todo_remark) || '生产订单自动生成',
            operatorId,
            onTodoIdChange: (todoId) =>
                this.updatePhaseTodoId(production.production_id, phase, todoId),
        });
    }

    /** 回写阶段关联待办ID到生产订单 */
    private async updatePhaseTodoId(
        productionId: string,
        phase: ProductionPhase,
        todoId: string | null
    ): Promise<void> {
        const patch: Partial<ProductionOrder> =
            phase === ProductionPhase.Inspection
                ? { inspection_todo_id: todoId, update_time: new Date() }
                : { package_todo_id: todoId, update_time: new Date() };
        await this.productionRepository.update({ production_id: productionId }, patch);
    }

    /**
     * 批量组装生产订单的产品行汇总文案(如:产品A×2、产品B×1)
     */
    private async loadProductSummary(productionIds: string[]): Promise<Map<string, string>> {
        const map = new Map<string, string>();
        if (productionIds.length === 0) {
            return map;
        }
        const items = await this.itemRepository.find({
            where: { production_id: In(productionIds), status: CommonStatus.Normal },
        });
        for (const item of items) {
            const prev = map.get(item.production_id);
            const text = `${item.product_name}×${item.quantity}`;
            map.set(item.production_id, prev ? `${prev}、${text}` : text);
        }
        return map;
    }

    /**
     * 批量查询规格文案(零件名称+规格),用于补充零件/包装材料展示
     */
    private async loadSpecTexts(
        specIds: string[]
    ): Promise<Map<string, { item_name: string; spec: string; unit: string | null }>> {
        const map = new Map<string, { item_name: string; spec: string; unit: string | null }>();
        if (specIds.length === 0) {
            return map;
        }
        const rows = await this.inventorySpecRepository
            .createQueryBuilder('spec')
            .leftJoin(InventoryItem, 'item', 'item.item_id = spec.item_id')
            .select([
                'spec.spec_id AS spec_id',
                'spec.spec AS spec',
                'item.name AS item_name',
                'item.unit AS unit',
            ])
            .where('spec.spec_id IN (:...specIds)', { specIds })
            .getRawMany<{
                spec_id: string;
                spec: string;
                item_name: string;
                unit: string | null;
            }>();
        for (const row of rows) {
            map.set(row.spec_id, { item_name: row.item_name, spec: row.spec, unit: row.unit });
        }
        return map;
    }

    /**
     * 批量查询用户姓名
     */
    private async loadUserNames(userIds: string[]): Promise<Map<string, string>> {
        const map = new Map<string, string>();
        if (userIds.length === 0) {
            return map;
        }
        const users = await AppDataSource.getRepository(User).find({
            where: { user_id: In(userIds) },
            select: ['user_id', 'name'],
        });
        for (const user of users) {
            map.set(user.user_id, user.name);
        }
        return map;
    }

    /**
     * 按产品行展开 BOM 清单(用于详情展示查漏)
     * 返回每产品每零件的 单台数量 与 总数量(单台×生产数量)
     */
    private async expandBom(items: ProductionOrderItem[]): Promise<
        {
            product_name: string;
            item_id: string;
            spec_id: string;
            item_name: string;
            item_code: string;
            spec: string;
            unit: string | null;
            quantity_per_product: number;
            quantity_total: number;
        }[]
    > {
        if (items.length === 0) {
            return [];
        }
        const rows = await this.productItemRepository
            .createQueryBuilder('pi')
            .leftJoin(InventoryItem, 'item', 'item.item_id = pi.item_id AND item.status = 1')
            .leftJoin(InventoryItemSpec, 'spec', 'spec.spec_id = pi.spec_id AND spec.status = 1')
            .leftJoin(Product, 'product', 'product.product_id = pi.product_id')
            .select([
                'pi.product_id AS product_id',
                'pi.item_id AS item_id',
                'pi.spec_id AS spec_id',
                'pi.quantity_per_product AS quantity_per_product',
                'item.name AS item_name',
                'item.code AS item_code',
                'item.unit AS unit',
                'spec.spec AS spec',
                'product.name AS product_name',
            ])
            .where('pi.product_id IN (:...productIds)', {
                productIds: [...new Set(items.map((i) => i.product_id))],
            })
            .andWhere('pi.status = :status', { status: CommonStatus.Normal })
            .getRawMany<{
                product_id: string;
                item_id: string;
                spec_id: string;
                quantity_per_product: number;
                item_name: string;
                item_code: string;
                unit: string | null;
                spec: string;
                product_name: string;
            }>();

        // 产品行数量映射(同产品多行时取各行分别展开)
        const quantityByProduct = new Map<string, number[]>();
        for (const item of items) {
            const list = quantityByProduct.get(item.product_id) ?? [];
            list.push(item.quantity);
            quantityByProduct.set(item.product_id, list);
        }

        const result: {
            product_name: string;
            item_id: string;
            spec_id: string;
            item_name: string;
            item_code: string;
            spec: string;
            unit: string | null;
            quantity_per_product: number;
            quantity_total: number;
        }[] = [];
        for (const row of rows) {
            const quantities = quantityByProduct.get(row.product_id) ?? [];
            const total = quantities.reduce((sum, q) => sum + q, 0);
            result.push({
                product_name: row.product_name,
                item_id: row.item_id,
                spec_id: row.spec_id,
                item_name: row.item_name,
                item_code: row.item_code,
                spec: row.spec,
                unit: row.unit,
                quantity_per_product: Number(row.quantity_per_product),
                quantity_total: Number(row.quantity_per_product) * total,
            });
        }
        return result;
    }
}

/**
 * 生成生产订单编号:SC+8位日期+3位当日递增(如SC20261208001)
 * - 取当日同格式最大序号递增,跨天自动归零;单日上限999
 * - 须在事务内调用,并发唯一冲突由数据库唯一约束兜底
 */
export async function generateProductionNo(manager: EntityManager): Promise<string> {
    const today = dayjs().format('YYYYMMDD');
    const result = await manager
        .createQueryBuilder(ProductionOrder, 'po')
        .select('MAX(SUBSTRING(po.production_no, 11)::INTEGER)', 'maxNum')
        .where('po.production_no ~ :pattern', { pattern: '^SC[0-9]{8}[0-9]{3}$' })
        .andWhere('SUBSTRING(po.production_no, 3, 8) = :today', { today })
        .getRawOne();

    const nextNum = (Number(result?.maxNum) || 0) + 1;
    if (nextNum > 999) {
        throw new BusinessError(9000, '生产订单编号已达当日上限');
    }
    return `SC${today}${String(nextNum).padStart(3, '0')}`;
}
