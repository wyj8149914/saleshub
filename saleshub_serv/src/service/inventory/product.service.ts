import { EntityManager, IsNull, Not } from 'typeorm';
import { InventoryItem, InventoryItemSpec } from '../../entity/item.entity';
import { ItemType } from '../../entity/itemType.entity';
import { Product, ProductItem, ProductModule } from '../../entity/product.entity';
import { MinioFile } from '../../entity/file.entity';
import {
    CreateProductDto,
    ProductIdDto,
    ListProductDto,
    UpdateProductDto,
    SetProductItemsDto,
    CreateModuleDto,
    UpdateModuleDto,
    ListModuleDto,
    ModuleIdDto,
    SetModuleItemsDto,
} from '../../dto/product.dto';
import { AppDataSource } from '../../config/database.config';
import { getLogger } from '../../utils/logger.util';
import { v7 } from 'uuid';
import { generateFileUrl } from '../../config/minio.config';
import { recordOperation } from '../log';
import { CommonStatus } from '../../interfaces/common.enum';

/** 产品零件原始行(getRawMany,联查零件/规格/类型信息) */
interface ProductItemRawRow {
    relation_id?: string;
    product_id?: string;
    module_id: string | null;
    item_id: string;
    spec_id: string;
    quantity_per_product: number;
    spec: string | null;
    remark: string | null;
    item_name: string | null;
    item_code: string | null;
    item_unit: string | null;
    type_id?: string | null;
    type_name?: string | null;
    warn_stock?: number | null;
    current_stock?: number | null;
}

export class ProductService {
    private productRepository = AppDataSource.getRepository(Product);
    private productItemRepository = AppDataSource.getRepository(ProductItem);
    private inventoryItemRepository = AppDataSource.getRepository(InventoryItem);
    private inventoryItemSpecRepository = AppDataSource.getRepository(InventoryItemSpec);
    private productModuleRepository = AppDataSource.getRepository(ProductModule);
    private logger = getLogger('SALESHUB_SERV');

    /**
     * 创建产品
     */
    async create(dto: CreateProductDto) {
        try {
            // 查询是否已有同名产品
            const existing = await this.productRepository.findOne({
                where: { name: dto.name, status: CommonStatus.Normal },
            });
            if (existing) {
                return { result: 1, msg: '产品名称已存在' };
            }

            const code = await this.generateProductCode();
            const productId = v7().replace(/-/g, '');
            const now = new Date();

            const product = new Product();
            product.product_id = productId;
            product.code = code;
            product.name = dto.name;
            if (dto.description) {
                product.description = dto.description;
            }
            if (dto.image_id) {
                product.image_id = dto.image_id;
            }
            if (dto.price !== undefined) {
                product.price = dto.price;
            }
            if (dto.remark !== undefined) {
                product.remark = dto.remark;
            }
            if (dto.model !== undefined) {
                product.model = dto.model;
            }
            product.status = CommonStatus.Normal;
            product.create_time = now;
            product.update_time = now;

            const saved = await this.productRepository.save(product);
            // 记录创建产品操作日志
            await recordOperation({
                operationType: 'PRODUCT',
                operationCode: 'create_product',
                operationDesc: `创建产品「${dto.name}」(${code})`,
                targetType: 'product',
                targetId: saved.product_id,
                targetName: dto.name,
                newValue: JSON.stringify({
                    name: dto.name,
                    code: code,
                    description: dto.description ?? null,
                    price: dto.price ?? null,
                    remark: dto.remark ?? null,
                }),
            });
            return { result: 0, msg: '创建成功', datas: { product_id: saved.product_id } };
        } catch (error) {
            this.logger.error('创建产品失败:', error);
            await recordOperation({
                operationType: 'PRODUCT',
                operationCode: 'create_product',
                operationDesc: '创建产品失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
            });
            return { result: 1, msg: '创建失败' };
        }
    }

    /**
     * 查询所有正常状态的产品
     */
    async list(dto: ListProductDto) {
        try {
            const queryBuilder = this.productRepository
                .createQueryBuilder('product')
                .leftJoin(MinioFile, 'file', 'file.relation_id = product.image_id')
                .select([
                    'product.product_id AS product_id',
                    'product.name AS name',
                    'product.code AS code',
                    'product.description AS description',
                    'product.image_id AS image_id',
                    'product.price AS price',
                    'product.remark AS remark',
                    'product.model AS model',
                    'file.object_name AS image_object_name',
                ])
                .where('product.status = :status', { status: CommonStatus.Normal });

            if (dto.name) {
                queryBuilder.andWhere('product.name LIKE :name', { name: `%${dto.name}%` });
            }
            if (dto.code) {
                queryBuilder.andWhere('product.code = :code', { code: dto.code });
            }

            const start = (dto.pageIndex - 1) * dto.pageSize;
            const total = await queryBuilder.getCount();
            const products = await queryBuilder
                // 按汉字拼音升序:GBK 编码顺序即常用汉字拼音顺序(混合英文名时英文在前)
                .orderBy("convert_to(product.name, 'GBK')", 'ASC')
                .limit(dto.pageSize)
                .offset(start)
                .getRawMany();

            // 查询产品图片
            products.forEach((product) => {
                product.image_url = generateFileUrl(product.image_object_name ?? '');
            });

            return { result: 0, msg: 'success', datas: { total, items: products } };
        } catch (error) {
            this.logger.error('查询产品列表失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    /**
     * 更新产品信息
     */
    async update(dto: UpdateProductDto) {
        try {
            // 查询是否已有同名产品
            const existing = await this.productRepository.findOne({
                where: {
                    name: dto.name,
                    product_id: Not(dto.product_id),
                    status: CommonStatus.Normal,
                },
            });
            if (existing) {
                return { result: 1, msg: '产品名称已存在' };
            }

            const product = await this.productRepository.findOne({
                where: { product_id: dto.product_id, status: CommonStatus.Normal },
            });
            if (!product) {
                return { result: 1, msg: '产品不存在' };
            }

            // 记录变更前值(用于操作日志)
            const oldValue = JSON.stringify({
                name: product.name,
                description: product.description ?? null,
                price: product.price ?? null,
                remark: product.remark ?? null,
            });

            product.name = dto.name;
            if (dto.description !== undefined) {
                product.description = dto.description;
            }
            if (dto.image_id !== undefined) {
                product.image_id = dto.image_id;
            }
            if (dto.price !== undefined) {
                product.price = dto.price;
            }
            if (dto.remark !== undefined) {
                product.remark = dto.remark;
            }
            if (dto.model !== undefined) {
                product.model = dto.model;
            }
            product.update_time = new Date();

            await this.productRepository.save(product);
            // 记录更新产品操作日志
            await recordOperation({
                operationType: 'PRODUCT',
                operationCode: 'update_product',
                operationDesc: `更新产品「${product.name}」(${product.code})`,
                targetType: 'product',
                targetId: dto.product_id,
                targetName: product.name,
                oldValue: oldValue,
                newValue: JSON.stringify({
                    name: product.name,
                    description: product.description ?? null,
                    price: product.price ?? null,
                    remark: product.remark ?? null,
                }),
            });
            return { result: 0, msg: '更新成功' };
        } catch (error) {
            this.logger.error('更新产品失败:', error);
            await recordOperation({
                operationType: 'PRODUCT',
                operationCode: 'update_product',
                operationDesc: '更新产品失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                targetId: dto.product_id,
            });
            return { result: 1, msg: '更新失败' };
        }
    }

    /**
     * 软删除产品(设置状态为2)
     */
    async delete(dto: ProductIdDto) {
        try {
            const product = await this.productRepository.findOne({
                where: { product_id: dto.product_id },
            });
            if (!product) {
                return { result: 1, msg: '产品不存在' };
            }

            const now = new Date();
            await this.productRepository.manager.transaction(async (manager) => {
                await manager.update(
                    Product,
                    { product_id: dto.product_id },
                    { status: CommonStatus.Disabled, update_time: now }
                );
                await manager.update(
                    ProductItem,
                    { product_id: dto.product_id, status: CommonStatus.Normal },
                    { status: CommonStatus.Disabled, update_time: now }
                );
            });

            // 记录删除产品操作日志
            await recordOperation({
                operationType: 'PRODUCT',
                operationCode: 'delete_product',
                operationDesc: `删除产品「${product.name}」(${product.code})`,
                targetType: 'product',
                targetId: dto.product_id,
                targetName: product.name,
                oldValue: JSON.stringify({
                    name: product.name,
                    code: product.code,
                    status: product.status,
                }),
            });
            return { result: 0, msg: '删除成功' };
        } catch (error) {
            this.logger.error('删除产品失败:', error);
            await recordOperation({
                operationType: 'PRODUCT',
                operationCode: 'delete_product',
                operationDesc: '删除产品失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                targetId: dto.product_id,
            });
            return { result: 1, msg: '删除失败' };
        }
    }

    /**
     * 设置产品零件(全量覆盖语义)
     * 传入 product_id 与完整 item 列表(含 spec_id),使产品的有效关联(status=1)等于列表
     */
    async setProductItems(dto: SetProductItemsDto) {
        try {
            const product = await this.productRepository.findOne({
                where: { product_id: dto.product_id, status: CommonStatus.Normal },
            });
            if (!product) {
                return { result: 1, msg: '产品不存在' };
            }

            // 检查产品是否已有模块
            const moduleCount = await this.productModuleRepository.count({
                where: { product_id: dto.product_id, status: CommonStatus.Normal },
            });
            if (moduleCount > 0) {
                return { result: 1, msg: '该产品已使用模块方式管理零件，无法直接关联零件' };
            }

            if (dto.items.length === 0) {
                await this.productItemRepository.update(
                    { product_id: dto.product_id },
                    { status: CommonStatus.Disabled, update_time: new Date() }
                );
                // 记录清空产品零件操作日志
                await recordOperation({
                    operationType: 'PRODUCT',
                    operationCode: 'set_product_items',
                    operationDesc: `设置产品「${product.name}」零件,清空全部明细`,
                    targetType: 'product',
                    targetId: dto.product_id,
                    targetName: product.name,
                    attachData: { itemCount: 0 },
                });
                return { result: 0, msg: '设置成功' };
            }

            // 去重校验:(item_id, spec_id) 必须唯一
            const keys = dto.items.map((it) => `${it.item_id}||${it.spec_id}`);
            const dedup = new Set(keys);
            if (dedup.size !== keys.length) {
                return { result: 1, msg: '零件列表存在重复的(零件+规格)' };
            }

            const itemIds = [...new Set(dto.items.map((it) => it.item_id))];
            const items = await this.inventoryItemRepository
                .createQueryBuilder('item')
                .where('item.item_id IN (:...ids) AND item.status = :status', {
                    ids: itemIds,
                    status: CommonStatus.Normal,
                })
                .getMany();
            if (items.length !== itemIds.length) {
                const found = new Set(items.map((i: InventoryItem) => i.item_id));
                const missing = itemIds.filter((id) => !found.has(id));
                return { result: 1, msg: `零件不存在或已停用: ${missing.join(',')}` };
            }

            const specIds = dto.items.map((it) => it.spec_id);
            const specRows = await this.inventoryItemSpecRepository
                .createQueryBuilder('s')
                .where('s.spec_id IN (:...ids) AND s.status = :status', {
                    ids: specIds,
                    status: CommonStatus.Normal,
                })
                .getMany();
            const specMap = new Map(specRows.map((s) => [s.spec_id, s]));
            for (const it of dto.items) {
                const specRow = specMap.get(it.spec_id);
                if (!specRow) {
                    return { result: 1, msg: `规格不存在或已停用: ${it.spec_id}` };
                }
                if (specRow.item_id !== it.item_id) {
                    return { result: 1, msg: `规格 ${it.spec_id} 不属于零件 ${it.item_id}` };
                }
            }

            const now = new Date();
            const productItems: ProductItem[] = dto.items.map((it) => {
                const pi = new ProductItem();
                pi.relation_id = v7().replace(/-/g, '');
                pi.product_id = dto.product_id;
                pi.item_id = it.item_id;
                pi.module_id = null; // 确保直接关联时 module_id 为空
                pi.quantity_per_product = it.quantity_per_product ?? 1;
                pi.spec_id = it.spec_id;
                pi.remark = it.remark ?? null;
                pi.status = CommonStatus.Normal;
                pi.create_time = now;
                pi.update_time = now;
                return pi;
            });

            await this.productItemRepository.manager.transaction(async (manager: EntityManager) => {
                await manager.update(
                    ProductItem,
                    { product_id: dto.product_id },
                    { status: CommonStatus.Disabled, update_time: now }
                );
                await manager.save(ProductItem, productItems);
            });

            // 记录设置产品零件操作日志
            await recordOperation({
                operationType: 'PRODUCT',
                operationCode: 'set_product_items',
                operationDesc: `设置产品「${product.name}」零件,共 ${dto.items.length} 项明细`,
                targetType: 'product',
                targetId: dto.product_id,
                targetName: product.name,
                attachData: { itemCount: dto.items.length },
            });
            return { result: 0, msg: '设置成功' };
        } catch (error) {
            this.logger.error('设置产品零件失败:', error);
            await recordOperation({
                operationType: 'PRODUCT',
                operationCode: 'set_product_items',
                operationDesc: '设置产品零件失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                targetId: dto.product_id,
            });
            return { result: 1, msg: '设置失败' };
        }
    }

    /**
     * 查询产品的零件列表(含模块分组信息)
     */
    async getProductItems(dto: ProductIdDto) {
        try {
            const mode = await this.getProductItemMode(dto.product_id);

            if (mode === 'module') {
                // 模块方式：返回模块列表及每个模块下的零件
                const modules = await this.productModuleRepository
                    .createQueryBuilder('m')
                    .where('m.product_id = :productId AND m.status = :status', {
                        productId: dto.product_id,
                        status: CommonStatus.Normal,
                    })
                    .orderBy('m.sort_order', 'ASC')
                    .addOrderBy('m.create_time', 'ASC')
                    .getMany();

                const moduleIds = modules.map((m) => m.module_id);
                let allItems: ProductItemRawRow[] = [];

                if (moduleIds.length > 0) {
                    allItems = await this.productItemRepository
                        .createQueryBuilder('pi')
                        .leftJoin(InventoryItem, 'i', 'i.item_id = pi.item_id')
                        .leftJoin(InventoryItemSpec, 's', 's.spec_id = pi.spec_id AND s.status = 1')
                        .leftJoin(ItemType, 't', 't.type_id = i.type_id')
                        .select([
                            'pi.relation_id AS relation_id',
                            'pi.product_id AS product_id',
                            'pi.module_id AS module_id',
                            'pi.item_id AS item_id',
                            'pi.quantity_per_product AS quantity_per_product',
                            'pi.spec_id AS spec_id',
                            's.spec AS spec',
                            'pi.remark AS remark',
                            'i.name AS item_name',
                            'i.code AS item_code',
                            'i.unit AS item_unit',
                            'i.type_id AS type_id',
                            't.type_name AS type_name',
                            'i.warn_stock AS warn_stock',
                            's.current_stock AS current_stock',
                        ])
                        .where('pi.module_id IN (:...moduleIds) AND pi.status = :status', {
                            moduleIds,
                            status: CommonStatus.Normal,
                        })
                        .orderBy('pi.create_time', 'DESC')
                        .getRawMany<ProductItemRawRow>();
                }

                // 按模块分组
                const modulesWithItems = modules.map((m) => ({
                    module_id: m.module_id,
                    name: m.name,
                    sort_order: m.sort_order,
                    remark: m.remark,
                    items: allItems.filter((item) => item.module_id === m.module_id),
                }));

                return {
                    result: 0,
                    msg: 'success',
                    datas: {
                        use_module: true,
                        modules: modulesWithItems,
                    },
                };
            } else {
                // 直接关联方式：返回零件列表
                const rows = await this.productItemRepository
                    .createQueryBuilder('pi')
                    .leftJoin(InventoryItem, 'i', 'i.item_id = pi.item_id')
                    .leftJoin(InventoryItemSpec, 's', 's.spec_id = pi.spec_id AND s.status = 1')
                    .leftJoin(ItemType, 't', 't.type_id = i.type_id')
                    .select([
                        'pi.relation_id AS relation_id',
                        'pi.product_id AS product_id',
                        'pi.module_id AS module_id',
                        'pi.item_id AS item_id',
                        'pi.quantity_per_product AS quantity_per_product',
                        'pi.spec_id AS spec_id',
                        's.spec AS spec',
                        'pi.remark AS remark',
                        'i.name AS item_name',
                        'i.code AS item_code',
                        'i.unit AS item_unit',
                        'i.type_id AS type_id',
                        't.type_name AS type_name',
                        'i.warn_stock AS warn_stock',
                        's.current_stock AS current_stock',
                    ])
                    .where(
                        'pi.product_id = :productId AND pi.status = :status AND pi.module_id IS NULL',
                        {
                            productId: dto.product_id,
                            status: CommonStatus.Normal,
                        }
                    )
                    .orderBy('pi.create_time', 'DESC')
                    .getRawMany<ProductItemRawRow>();

                return {
                    result: 0,
                    msg: 'success',
                    datas: {
                        use_module: false,
                        items: rows,
                    },
                };
            }
        } catch (error) {
            this.logger.error('查询产品零件失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    /**
     * 检查产品的零件关联模式
     * @returns 'module' - 使用模块方式, 'direct' - 直接关联方式, 'none' - 未选择
     */
    private async getProductItemMode(productId: string): Promise<'module' | 'direct' | 'none'> {
        // 检查是否有模块
        const moduleCount = await this.productModuleRepository.count({
            where: { product_id: productId, status: CommonStatus.Normal },
        });
        if (moduleCount > 0) {
            return 'module';
        }

        // 检查是否有直接关联的零件
        const directItemCount = await this.productItemRepository.count({
            where: { product_id: productId, status: CommonStatus.Normal, module_id: IsNull() },
        });
        if (directItemCount > 0) {
            return 'direct';
        }

        return 'none';
    }

    /**
     * 创建模块
     */
    async createModule(dto: CreateModuleDto) {
        try {
            // 检查产品是否存在
            const product = await this.productRepository.findOne({
                where: { product_id: dto.product_id, status: CommonStatus.Normal },
            });
            if (!product) {
                return { result: 1, msg: '产品不存在' };
            }

            // 检查产品是否已有直接关联的零件
            const mode = await this.getProductItemMode(dto.product_id);
            if (mode === 'direct') {
                return { result: 1, msg: '该产品已直接关联零件，无法创建模块' };
            }

            // 检查模块名称是否重复
            const existing = await this.productModuleRepository.findOne({
                where: { product_id: dto.product_id, name: dto.name, status: CommonStatus.Normal },
            });
            if (existing) {
                return { result: 1, msg: '模块名称已存在' };
            }

            const moduleId = v7().replace(/-/g, '');
            const now = new Date();

            const module = new ProductModule();
            module.module_id = moduleId;
            module.product_id = dto.product_id;
            module.name = dto.name;
            if (dto.sort_order !== undefined) {
                module.sort_order = dto.sort_order;
            }
            if (dto.remark) {
                module.remark = dto.remark;
            }
            module.status = CommonStatus.Normal;
            module.create_time = now;
            module.update_time = now;

            await this.productModuleRepository.save(module);
            // 记录创建模块操作日志
            await recordOperation({
                operationType: 'PRODUCT',
                operationCode: 'create_product_module',
                operationDesc: `创建产品模块「${dto.name}」(产品: ${product.name})`,
                targetType: 'product_module',
                targetId: moduleId,
                targetName: dto.name,
                newValue: JSON.stringify({
                    name: dto.name,
                    product_id: dto.product_id,
                    sort_order: module.sort_order ?? null,
                    remark: module.remark ?? null,
                }),
            });
            return { result: 0, msg: '创建成功', datas: { module_id: moduleId } };
        } catch (error) {
            this.logger.error('创建模块失败:', error);
            await recordOperation({
                operationType: 'PRODUCT',
                operationCode: 'create_product_module',
                operationDesc: '创建模块失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
            });
            return { result: 1, msg: '创建失败' };
        }
    }

    /**
     * 查询产品的模块列表
     */
    async listModule(dto: ListModuleDto) {
        try {
            const modules = await this.productModuleRepository
                .createQueryBuilder('m')
                .select([
                    'm.module_id AS module_id',
                    'm.name AS name',
                    'm.sort_order AS sort_order',
                    'm.remark AS remark',
                ])
                .where('m.product_id = :productId AND m.status = :status', {
                    productId: dto.product_id,
                    status: CommonStatus.Normal,
                })
                .orderBy('m.sort_order', 'ASC')
                .addOrderBy('m.create_time', 'ASC')
                .getRawMany();

            return { result: 0, msg: 'success', datas: modules };
        } catch (error) {
            this.logger.error('查询模块列表失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    /**
     * 更新模块信息
     */
    async updateModule(dto: UpdateModuleDto) {
        try {
            const module = await this.productModuleRepository.findOne({
                where: { module_id: dto.module_id, status: CommonStatus.Normal },
            });
            if (!module) {
                return { result: 1, msg: '模块不存在' };
            }

            // 记录变更前值(用于操作日志)
            const oldValue = JSON.stringify({
                name: module.name,
                sort_order: module.sort_order ?? null,
                remark: module.remark ?? null,
            });

            // 如果修改名称，检查是否重复
            if (dto.name && dto.name !== module.name) {
                const existing = await this.productModuleRepository.findOne({
                    where: {
                        product_id: module.product_id,
                        name: dto.name,
                        status: CommonStatus.Normal,
                    },
                });
                if (existing) {
                    return { result: 1, msg: '模块名称已存在' };
                }
                module.name = dto.name;
            }

            if (dto.sort_order !== undefined) {
                module.sort_order = dto.sort_order;
            }
            if (dto.remark !== undefined) {
                module.remark = dto.remark;
            }
            module.update_time = new Date();

            await this.productModuleRepository.save(module);
            // 记录更新模块操作日志
            await recordOperation({
                operationType: 'PRODUCT',
                operationCode: 'update_product_module',
                operationDesc: `更新产品模块「${module.name}」`,
                targetType: 'product_module',
                targetId: dto.module_id,
                targetName: module.name,
                oldValue: oldValue,
                newValue: JSON.stringify({
                    name: module.name,
                    sort_order: module.sort_order ?? null,
                    remark: module.remark ?? null,
                }),
            });
            return { result: 0, msg: '更新成功' };
        } catch (error) {
            this.logger.error('更新模块失败:', error);
            await recordOperation({
                operationType: 'PRODUCT',
                operationCode: 'update_product_module',
                operationDesc: '更新模块失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                targetId: dto.module_id,
            });
            return { result: 1, msg: '更新失败' };
        }
    }

    /**
     * 删除模块
     */
    async deleteModule(dto: ModuleIdDto) {
        try {
            const module = await this.productModuleRepository.findOne({
                where: { module_id: dto.module_id },
            });
            if (!module) {
                return { result: 1, msg: '模块不存在' };
            }

            // 检查模块下是否有零件
            const itemCount = await this.productItemRepository.count({
                where: { module_id: dto.module_id, status: CommonStatus.Normal },
            });
            if (itemCount > 0) {
                return { result: 1, msg: '模块下存在零件，无法删除' };
            }

            const now = new Date();
            await this.productModuleRepository.update(
                { module_id: dto.module_id },
                { status: CommonStatus.Disabled, update_time: now }
            );

            // 记录删除模块操作日志
            await recordOperation({
                operationType: 'PRODUCT',
                operationCode: 'delete_product_module',
                operationDesc: `删除产品模块「${module.name}」`,
                targetType: 'product_module',
                targetId: dto.module_id,
                targetName: module.name,
                oldValue: JSON.stringify({
                    name: module.name,
                    product_id: module.product_id,
                    sort_order: module.sort_order,
                    status: module.status,
                }),
            });
            return { result: 0, msg: '删除成功' };
        } catch (error) {
            this.logger.error('删除模块失败:', error);
            await recordOperation({
                operationType: 'PRODUCT',
                operationCode: 'delete_product_module',
                operationDesc: '删除模块失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                targetId: dto.module_id,
            });
            return { result: 1, msg: '删除失败' };
        }
    }

    /**
     * 设置模块的零件列表(全量覆盖语义)
     */
    async setModuleItems(dto: SetModuleItemsDto) {
        try {
            const module = await this.productModuleRepository.findOne({
                where: { module_id: dto.module_id, status: CommonStatus.Normal },
            });
            if (!module) {
                return { result: 1, msg: '模块不存在' };
            }

            if (dto.items.length === 0) {
                await this.productItemRepository.update(
                    { module_id: dto.module_id },
                    { status: CommonStatus.Disabled, update_time: new Date() }
                );
                // 记录清空模块零件操作日志
                await recordOperation({
                    operationType: 'PRODUCT',
                    operationCode: 'set_module_items',
                    operationDesc: `设置模块「${module.name}」零件,清空全部明细`,
                    targetType: 'product_module',
                    targetId: dto.module_id,
                    targetName: module.name,
                    attachData: { itemCount: 0 },
                });
                return { result: 0, msg: '设置成功' };
            }

            // 去重校验:(item_id, spec_id) 必须唯一
            const keys = dto.items.map((it) => `${it.item_id}||${it.spec_id}`);
            const dedup = new Set(keys);
            if (dedup.size !== keys.length) {
                return { result: 1, msg: '零件列表存在重复的(零件+规格)' };
            }

            // 校验零件是否存在
            const itemIds = [...new Set(dto.items.map((it) => it.item_id))];
            const items = await this.inventoryItemRepository
                .createQueryBuilder('item')
                .where('item.item_id IN (:...ids) AND item.status = :status', {
                    ids: itemIds,
                    status: CommonStatus.Normal,
                })
                .getMany();
            if (items.length !== itemIds.length) {
                const found = new Set(items.map((i: InventoryItem) => i.item_id));
                const missing = itemIds.filter((id) => !found.has(id));
                return { result: 1, msg: `零件不存在或已停用: ${missing.join(',')}` };
            }

            // 校验规格
            const specIds = dto.items.map((it) => it.spec_id);
            const specRows = await this.inventoryItemSpecRepository
                .createQueryBuilder('s')
                .where('s.spec_id IN (:...ids) AND s.status = :status', {
                    ids: specIds,
                    status: CommonStatus.Normal,
                })
                .getMany();
            const specMap = new Map(specRows.map((s) => [s.spec_id, s]));
            for (const it of dto.items) {
                const specRow = specMap.get(it.spec_id);
                if (!specRow) {
                    return { result: 1, msg: `规格不存在或已停用: ${it.spec_id}` };
                }
                if (specRow.item_id !== it.item_id) {
                    return {
                        result: 1,
                        msg: `规格 ${it.spec_id} 不属于零件 ${it.item_id}`,
                    };
                }
            }

            const now = new Date();
            const productItems: ProductItem[] = dto.items.map((it) => {
                const pi = new ProductItem();
                pi.relation_id = v7().replace(/-/g, '');
                pi.product_id = module.product_id;
                pi.item_id = it.item_id;
                pi.module_id = dto.module_id;
                pi.quantity_per_product = it.quantity_per_product ?? 1;
                pi.spec_id = it.spec_id;
                pi.remark = it.remark ?? null;
                pi.status = CommonStatus.Normal;
                pi.create_time = now;
                pi.update_time = now;
                return pi;
            });

            await this.productItemRepository.manager.transaction(async (manager: EntityManager) => {
                await manager.update(
                    ProductItem,
                    { module_id: dto.module_id },
                    { status: CommonStatus.Disabled, update_time: now }
                );
                await manager.save(ProductItem, productItems);
            });

            // 记录设置模块零件操作日志
            await recordOperation({
                operationType: 'PRODUCT',
                operationCode: 'set_module_items',
                operationDesc: `设置模块「${module.name}」零件,共 ${dto.items.length} 项明细`,
                targetType: 'product_module',
                targetId: dto.module_id,
                targetName: module.name,
                attachData: { itemCount: dto.items.length },
            });
            return { result: 0, msg: '设置成功' };
        } catch (error) {
            this.logger.error('设置模块零件失败:', error);
            await recordOperation({
                operationType: 'PRODUCT',
                operationCode: 'set_module_items',
                operationDesc: '设置模块零件失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                targetId: dto.module_id,
            });
            return { result: 1, msg: '设置失败' };
        }
    }

    /**
     * 查询模块的零件列表
     */
    async getModuleItems(dto: ModuleIdDto) {
        try {
            const module = await this.productModuleRepository.findOne({
                where: { module_id: dto.module_id, status: CommonStatus.Normal },
            });
            if (!module) {
                return { result: 1, msg: '模块不存在' };
            }

            const rows = await this.productItemRepository
                .createQueryBuilder('pi')
                .leftJoin(InventoryItem, 'i', 'i.item_id = pi.item_id')
                .leftJoin(InventoryItemSpec, 's', 's.spec_id = pi.spec_id AND s.status = 1')
                .leftJoin(ItemType, 't', 't.type_id = i.type_id')
                .select([
                    'pi.relation_id AS relation_id',
                    'pi.product_id AS product_id',
                    'pi.module_id AS module_id',
                    'pi.item_id AS item_id',
                    'pi.quantity_per_product AS quantity_per_product',
                    'pi.spec_id AS spec_id',
                    's.spec AS spec',
                    'pi.remark AS remark',
                    'i.name AS item_name',
                    'i.code AS item_code',
                    'i.unit AS item_unit',
                    'i.type_id AS type_id',
                    't.type_name AS type_name',
                    'i.warn_stock AS warn_stock',
                    's.current_stock AS current_stock',
                ])
                .where('pi.module_id = :moduleId AND pi.status = :status', {
                    moduleId: dto.module_id,
                    status: CommonStatus.Normal,
                })
                .orderBy('pi.create_time', 'DESC')
                .getRawMany();

            return { result: 0, msg: 'success', datas: { items: rows } };
        } catch (error) {
            this.logger.error('查询模块零件失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    async getProductDetail(dto: ProductIdDto) {
        try {
            const product = await this.productRepository.findOne({
                where: { product_id: dto.product_id, status: CommonStatus.Normal },
                select: [
                    'product_id',
                    'name',
                    'model',
                    'code',
                    'description',
                    'image_id',
                    'price',
                    'remark',
                ],
            });
            if (!product) {
                return { result: 1, msg: '产品不存在' };
            }

            const modules = await this.productModuleRepository.find({
                where: { product_id: dto.product_id, status: CommonStatus.Normal },
                select: ['module_id', 'name', 'sort_order', 'remark'],
                order: { sort_order: 'ASC' },
            });

            const items = await this.productItemRepository
                .createQueryBuilder('pi')
                .leftJoin(InventoryItem, 'i', 'i.item_id = pi.item_id')
                .leftJoin(InventoryItemSpec, 's', 's.spec_id = pi.spec_id AND s.status = 1')
                .select([
                    'pi.item_id AS item_id',
                    'pi.spec_id AS spec_id',
                    's.spec AS spec',
                    's.price AS price',
                    's.current_stock AS current_stock',
                    'pi.module_id AS module_id',
                    'i.name AS item_name',
                    'i.code AS item_code',
                    'i.unit AS item_unit',
                    'pi.quantity_per_product AS quantity_per_product',
                    'pi.remark AS remark',
                ])
                .where('pi.product_id = :productId AND pi.status = :status', {
                    productId: dto.product_id,
                    status: CommonStatus.Normal,
                })
                .orderBy('pi.create_time', 'DESC')
                .getRawMany<ProductItemRawRow>();

            // 关联模式,合并数据
            let mode = 'none';
            const returnData: {
                product: Product;
                mode: string;
                modules?: (ProductModule & { items: ProductItemRawRow[] })[];
                items?: ProductItemRawRow[];
            } = { product, mode: 'none' };
            if (modules.length > 0) {
                // 如果是模块,将零件放到对应的模块下
                mode = 'module';
                const moduleMap = new Map<string, ProductItemRawRow[]>();
                items.forEach((item) => {
                    const key = item.module_id ?? '';
                    if (moduleMap.has(key)) {
                        moduleMap.get(key)?.push(item);
                    } else {
                        moduleMap.set(key, [item]);
                    }
                });
                returnData.modules = modules.map((m) => ({
                    ...m,
                    items: moduleMap.get(m.module_id) || [],
                }));
                returnData.mode = mode;
            } else if (items.length > 0) {
                mode = 'direct';
                returnData.items = items;
                returnData.mode = mode;
            } else {
                mode = 'none';
                returnData.mode = mode;
            }

            return { result: 0, msg: 'success', datas: returnData };
        } catch (error) {
            this.logger.error('查询产品详情失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    /**
     * 生成产品编码:PR + 6位递增数字(如 PR000001)
     */
    private async generateProductCode() {
        const result = await this.productRepository
            .createQueryBuilder('product')
            .select('MAX(SUBSTRING(product.code, 3)::INTEGER)', 'maxNum')
            .where('product.code ~ :pattern', { pattern: '^PR[0-9]{6}$' })
            .getRawOne();

        const nextNum = (Number(result?.maxNum) || 0) + 1;
        if (nextNum > 999999) {
            throw new Error('产品编码已达上限');
        }
        return `PR${String(nextNum).padStart(6, '0')}`;
    }
}
