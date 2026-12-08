import { v7 } from 'uuid';
import { EntityManager, In } from 'typeorm';
import { AppDataSource } from '../../config/database.config';
import {
    InspectionTemplate,
    InspectionTemplateItem,
    ProductionStepTemplate,
    ProductionStepTemplateItem,
} from '../../entity/productionOrder.entity';
import {
    CreateInspectionTemplateDto,
    CreateStepTemplateDto,
    TemplateIdDto,
    UpdateInspectionTemplateDto,
    UpdateStepTemplateDto,
} from '../../dto/production.dto';
import { getLogger } from '../../utils/logger.util';
import { BusinessError } from '../../utils/error.util';
import { checkAdmin } from '../common';
import { recordOperation } from '../log';
import { CommonStatus, YesNo } from '../../interfaces/common.enum';
import dayjs from 'dayjs';

/** 模板项列表条目 */
interface TemplateItemRow {
    relation_id: string;
    step_name?: string;
    /** 检验项时为检验项名称 */
    item_name?: string;
    criteria?: string | null;
    step_type?: number;
    sort_order: number;
}

/** 步骤模板条目 */
interface StepTemplateRow {
    template_id: string;
    template_name: string;
    is_default: number;
    remark: string | null;
    status: number;
    create_time: string;
    steps: TemplateItemRow[];
}

/** 检验模板条目 */
interface InspectionTemplateRow {
    template_id: string;
    template_name: string;
    is_default: number;
    remark: string | null;
    status: number;
    create_time: string;
    items: TemplateItemRow[];
}

/** 模板列表响应 */
interface TemplateListResult<T> {
    result: number;
    msg: string;
    datas?: { items: T[] };
}

/** 模板操作响应 */
interface TemplateOpResult {
    result: number;
    msg: string;
}

export class ProductionTemplateService {
    private stepTemplateRepository = AppDataSource.getRepository(ProductionStepTemplate);
    private stepTemplateItemRepository = AppDataSource.getRepository(ProductionStepTemplateItem);
    private inspectionTemplateRepository = AppDataSource.getRepository(InspectionTemplate);
    private inspectionTemplateItemRepository = AppDataSource.getRepository(InspectionTemplateItem);
    private logger = getLogger('PRODUCTION_TPL_SERV');

    // ============ 生产步骤模板 ============

    /**
     * 新建生产步骤模板(POST /production/template/create)
     * - 仅 admin 可操作;步骤按提交顺序落 sort_order
     * - 设为默认模板时自动取消其它模板的默认标记
     */
    async createStepTemplate(dto: CreateStepTemplateDto): Promise<TemplateOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, '仅管理员可维护生产步骤模板');
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            await AppDataSource.transaction(async (manager) => {
                const now = new Date();
                const template = manager.create(ProductionStepTemplate, {
                    template_id: v7().replace(/-/g, ''),
                    template_name: dto.template_name,
                    is_default: dto.is_default ?? YesNo.No,
                    remark: dto.remark ?? null,
                    user_id: dto.user_id,
                    status: CommonStatus.Normal,
                    create_time: now,
                    update_time: now,
                });
                await manager.save(template);

                // 步骤项按提交顺序落库
                await this.saveStepTemplateItems(manager, template.template_id, dto.steps);

                // 设为默认时取消其它模板的默认标记
                if (template.is_default === YesNo.Yes) {
                    await this.clearOtherDefaults(
                        manager,
                        ProductionStepTemplate,
                        template.template_id
                    );
                }
            });

            this.logger.info('生产步骤模板新建完成:', { template_name: dto.template_name });
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'create_step_template',
                operationDesc: `新建生产步骤模板「${dto.template_name}」`,
                operatorId: dto.user_id,
                targetType: 'production_step_template',
                targetName: dto.template_name,
                newValue: JSON.stringify({ template_name: dto.template_name, steps: dto.steps }),
            });
            return { result: 0, msg: '创建成功' };
        } catch (error) {
            this.logger.error('生产步骤模板新建失败:', error);
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'create_step_template',
                operationDesc: '新建生产步骤模板失败',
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
     * 修改生产步骤模板(POST /production/template/update)
     * - 仅 admin 可操作;steps 传入时整体替换(旧行软删并写入新行)
     */
    async updateStepTemplate(dto: UpdateStepTemplateDto): Promise<TemplateOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, '仅管理员可维护生产步骤模板');
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const template = await this.stepTemplateRepository.findOne({
                where: { template_id: dto.template_id, status: CommonStatus.Normal },
            });
            if (!template) {
                return { result: 1, msg: '模板不存在或已停用' };
            }

            await AppDataSource.transaction(async (manager) => {
                await manager.update(
                    ProductionStepTemplate,
                    { template_id: dto.template_id },
                    {
                        template_name: dto.template_name ?? template.template_name,
                        is_default: dto.is_default ?? template.is_default,
                        remark: dto.remark ?? template.remark,
                        update_time: new Date(),
                    }
                );

                // 步骤列表传入时整体替换
                if (dto.steps) {
                    await manager.update(
                        ProductionStepTemplateItem,
                        { template_id: dto.template_id },
                        { status: CommonStatus.Disabled, update_time: new Date() }
                    );
                    await this.saveStepTemplateItems(manager, dto.template_id, dto.steps);
                }

                if ((dto.is_default ?? template.is_default) === YesNo.Yes) {
                    await this.clearOtherDefaults(manager, ProductionStepTemplate, dto.template_id);
                }
            });

            this.logger.info('生产步骤模板修改完成:', { template_id: dto.template_id });
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'update_step_template',
                operationDesc: `修改生产步骤模板「${dto.template_name ?? template.template_name}」`,
                operatorId: dto.user_id,
                targetType: 'production_step_template',
                targetId: dto.template_id,
                targetName: dto.template_name ?? template.template_name,
                oldValue: JSON.stringify({
                    template_name: template.template_name,
                    is_default: template.is_default,
                }),
                newValue: JSON.stringify({
                    template_name: dto.template_name ?? template.template_name,
                    is_default: dto.is_default ?? template.is_default,
                    steps: dto.steps,
                }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('生产步骤模板修改失败:', error);
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'update_step_template',
                operationDesc: '修改生产步骤模板失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
            });
            return { result: 1, msg: '修改失败' };
        }
    }

    /**
     * 删除生产步骤模板(POST /production/template/delete)
     * - 软删除:模板与模板项 status 置2;已生成的生产订单步骤不受影响
     */
    async deleteStepTemplate(dto: TemplateIdDto): Promise<TemplateOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, '仅管理员可维护生产步骤模板');
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const template = await this.stepTemplateRepository.findOne({
                where: { template_id: dto.template_id, status: CommonStatus.Normal },
            });
            if (!template) {
                return { result: 1, msg: '模板不存在或已停用' };
            }

            await AppDataSource.transaction(async (manager) => {
                await manager.update(
                    ProductionStepTemplate,
                    { template_id: dto.template_id },
                    { status: CommonStatus.Disabled, update_time: new Date() }
                );
                await manager.update(
                    ProductionStepTemplateItem,
                    { template_id: dto.template_id },
                    { status: CommonStatus.Disabled, update_time: new Date() }
                );
            });

            this.logger.info('生产步骤模板删除完成:', { template_id: dto.template_id });
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'delete_step_template',
                operationDesc: `删除生产步骤模板「${template.template_name}」`,
                operatorId: dto.user_id,
                targetType: 'production_step_template',
                targetId: dto.template_id,
                targetName: template.template_name,
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('生产步骤模板删除失败:', error);
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'delete_step_template',
                operationDesc: '删除生产步骤模板失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
            });
            return { result: 1, msg: '删除失败' };
        }
    }

    /**
     * 查询生产步骤模板列表(GET /production/template/list)
     * - 只查正常状态,模板项按 sort_order 排序
     */
    async listStepTemplates(): Promise<TemplateListResult<StepTemplateRow>> {
        try {
            const templates = await this.stepTemplateRepository.find({
                where: { status: CommonStatus.Normal },
                order: { create_time: 'DESC' },
            });
            const items = templates.length
                ? await this.stepTemplateItemRepository.find({
                      where: {
                          template_id: In(templates.map((t) => t.template_id)),
                          status: CommonStatus.Normal,
                      },
                      order: { sort_order: 'ASC' },
                  })
                : [];

            const grouped = new Map<string, TemplateItemRow[]>();
            for (const item of items) {
                const list = grouped.get(item.template_id) ?? [];
                list.push({
                    relation_id: item.relation_id,
                    step_name: item.step_name,
                    step_type: item.step_type,
                    sort_order: item.sort_order,
                });
                grouped.set(item.template_id, list);
            }

            const datas = templates.map((t) => ({
                template_id: t.template_id,
                template_name: t.template_name,
                is_default: t.is_default,
                remark: t.remark,
                status: t.status,
                create_time: dayjs(t.create_time).format('YYYY-MM-DD HH:mm:ss'),
                steps: grouped.get(t.template_id) ?? [],
            }));
            return { result: 0, msg: 'success', datas: { items: datas } };
        } catch (error) {
            this.logger.error('查询生产步骤模板列表失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    // ============ 检验模板 ============

    /**
     * 新建检验模板(POST /production/inspectionTemplate/create)
     * - 仅 admin 可操作;检验项按提交顺序落 sort_order
     */
    async createInspectionTemplate(dto: CreateInspectionTemplateDto): Promise<TemplateOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, '仅管理员可维护检验模板');
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            await AppDataSource.transaction(async (manager) => {
                const now = new Date();
                const template = manager.create(InspectionTemplate, {
                    template_id: v7().replace(/-/g, ''),
                    template_name: dto.template_name,
                    is_default: dto.is_default ?? YesNo.No,
                    remark: dto.remark ?? null,
                    user_id: dto.user_id,
                    status: CommonStatus.Normal,
                    create_time: now,
                    update_time: now,
                });
                await manager.save(template);

                await this.saveInspectionTemplateItems(manager, template.template_id, dto.items);

                if (template.is_default === YesNo.Yes) {
                    await this.clearOtherDefaults(
                        manager,
                        InspectionTemplate,
                        template.template_id
                    );
                }
            });

            this.logger.info('检验模板新建完成:', { template_name: dto.template_name });
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'create_inspection_template',
                operationDesc: `新建检验模板「${dto.template_name}」`,
                operatorId: dto.user_id,
                targetType: 'inspection_template',
                targetName: dto.template_name,
                newValue: JSON.stringify({ template_name: dto.template_name, items: dto.items }),
            });
            return { result: 0, msg: '创建成功' };
        } catch (error) {
            this.logger.error('检验模板新建失败:', error);
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'create_inspection_template',
                operationDesc: '新建检验模板失败',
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
     * 修改检验模板(POST /production/inspectionTemplate/update)
     * - 仅 admin 可操作;items 传入时整体替换
     */
    async updateInspectionTemplate(dto: UpdateInspectionTemplateDto): Promise<TemplateOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, '仅管理员可维护检验模板');
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const template = await this.inspectionTemplateRepository.findOne({
                where: { template_id: dto.template_id, status: CommonStatus.Normal },
            });
            if (!template) {
                return { result: 1, msg: '模板不存在或已停用' };
            }

            await AppDataSource.transaction(async (manager) => {
                await manager.update(
                    InspectionTemplate,
                    { template_id: dto.template_id },
                    {
                        template_name: dto.template_name ?? template.template_name,
                        is_default: dto.is_default ?? template.is_default,
                        remark: dto.remark ?? template.remark,
                        update_time: new Date(),
                    }
                );

                if (dto.items) {
                    await manager.update(
                        InspectionTemplateItem,
                        { template_id: dto.template_id },
                        { status: CommonStatus.Disabled, update_time: new Date() }
                    );
                    await this.saveInspectionTemplateItems(manager, dto.template_id, dto.items);
                }

                if ((dto.is_default ?? template.is_default) === YesNo.Yes) {
                    await this.clearOtherDefaults(manager, InspectionTemplate, dto.template_id);
                }
            });

            this.logger.info('检验模板修改完成:', { template_id: dto.template_id });
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'update_inspection_template',
                operationDesc: `修改检验模板「${dto.template_name ?? template.template_name}」`,
                operatorId: dto.user_id,
                targetType: 'inspection_template',
                targetId: dto.template_id,
                targetName: dto.template_name ?? template.template_name,
                oldValue: JSON.stringify({
                    template_name: template.template_name,
                    is_default: template.is_default,
                }),
                newValue: JSON.stringify({
                    template_name: dto.template_name ?? template.template_name,
                    is_default: dto.is_default ?? template.is_default,
                    items: dto.items,
                }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('检验模板修改失败:', error);
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'update_inspection_template',
                operationDesc: '修改检验模板失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
            });
            return { result: 1, msg: '修改失败' };
        }
    }

    /**
     * 删除检验模板(POST /production/inspectionTemplate/delete)
     * - 软删除:模板与模板项 status 置2;已生成的检验项不受影响
     */
    async deleteInspectionTemplate(dto: TemplateIdDto): Promise<TemplateOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, '仅管理员可维护检验模板');
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const template = await this.inspectionTemplateRepository.findOne({
                where: { template_id: dto.template_id, status: CommonStatus.Normal },
            });
            if (!template) {
                return { result: 1, msg: '模板不存在或已停用' };
            }

            await AppDataSource.transaction(async (manager) => {
                await manager.update(
                    InspectionTemplate,
                    { template_id: dto.template_id },
                    { status: CommonStatus.Disabled, update_time: new Date() }
                );
                await manager.update(
                    InspectionTemplateItem,
                    { template_id: dto.template_id },
                    { status: CommonStatus.Disabled, update_time: new Date() }
                );
            });

            this.logger.info('检验模板删除完成:', { template_id: dto.template_id });
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'delete_inspection_template',
                operationDesc: `删除检验模板「${template.template_name}」`,
                operatorId: dto.user_id,
                targetType: 'inspection_template',
                targetId: dto.template_id,
                targetName: template.template_name,
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('检验模板删除失败:', error);
            await recordOperation({
                operationType: 'PRODUCTION',
                operationCode: 'delete_inspection_template',
                operationDesc: '删除检验模板失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
            });
            return { result: 1, msg: '删除失败' };
        }
    }

    /**
     * 查询检验模板列表(GET /production/inspectionTemplate/list)
     */
    async listInspectionTemplates(): Promise<TemplateListResult<InspectionTemplateRow>> {
        try {
            const templates = await this.inspectionTemplateRepository.find({
                where: { status: CommonStatus.Normal },
                order: { create_time: 'DESC' },
            });
            const items = templates.length
                ? await this.inspectionTemplateItemRepository.find({
                      where: {
                          template_id: In(templates.map((t) => t.template_id)),
                          status: CommonStatus.Normal,
                      },
                      order: { sort_order: 'ASC' },
                  })
                : [];

            const grouped = new Map<string, TemplateItemRow[]>();
            for (const item of items) {
                const list = grouped.get(item.template_id) ?? [];
                list.push({
                    relation_id: item.relation_id,
                    item_name: item.item_name,
                    criteria: item.criteria,
                    sort_order: item.sort_order,
                });
                grouped.set(item.template_id, list);
            }

            const datas = templates.map((t) => ({
                template_id: t.template_id,
                template_name: t.template_name,
                is_default: t.is_default,
                remark: t.remark,
                status: t.status,
                create_time: dayjs(t.create_time).format('YYYY-MM-DD HH:mm:ss'),
                items: grouped.get(t.template_id) ?? [],
            }));
            return { result: 0, msg: 'success', datas: { items: datas } };
        } catch (error) {
            this.logger.error('查询检验模板列表失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    // ============ 私有方法 ============

    /**
     * 保存步骤模板项(须在事务内调用),按提交顺序落 sort_order
     */
    private async saveStepTemplateItems(
        manager: EntityManager,
        templateId: string,
        steps: { step_name: string; step_type: number }[]
    ): Promise<void> {
        const now = new Date();
        const rows = steps.map((step, index) =>
            manager.create(ProductionStepTemplateItem, {
                relation_id: v7().replace(/-/g, ''),
                template_id: templateId,
                step_name: step.step_name,
                step_type: step.step_type,
                sort_order: index,
                status: CommonStatus.Normal,
                create_time: now,
                update_time: now,
            })
        );
        await manager.save(rows);
    }

    /**
     * 保存检验模板项(须在事务内调用),按提交顺序落 sort_order
     */
    private async saveInspectionTemplateItems(
        manager: EntityManager,
        templateId: string,
        items: { item_name: string; criteria?: string }[]
    ): Promise<void> {
        const now = new Date();
        const rows = items.map((item, index) =>
            manager.create(InspectionTemplateItem, {
                relation_id: v7().replace(/-/g, ''),
                template_id: templateId,
                item_name: item.item_name,
                criteria: item.criteria ?? null,
                sort_order: index,
                status: CommonStatus.Normal,
                create_time: now,
                update_time: now,
            })
        );
        await manager.save(rows);
    }

    /**
     * 清除同类型其它模板的默认标记(须在事务内调用)
     */
    private async clearOtherDefaults(
        manager: EntityManager,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        entity: any,
        keepTemplateId: string
    ): Promise<void> {
        await manager
            .createQueryBuilder()
            .update(entity)
            .set({ is_default: YesNo.No, update_time: new Date() })
            .where('template_id != :keepId AND status = :status', {
                keepId: keepTemplateId,
                status: CommonStatus.Normal,
            })
            .execute();
    }
}
