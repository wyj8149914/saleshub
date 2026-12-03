import { In } from 'typeorm';
import { v7 } from 'uuid';
import { AppDataSource } from '../../config/database.config';
import { generateFileUrl } from '../../config/minio.config';
import { MinioFile } from '../../entity/file.entity';
import { User } from '../../entity/user.entity';
import { Process, ProcessCategory, ProcessNode } from '../../entity/process.entity';
import {
    CreateProcessCategoryDto,
    CreateProcessDto,
    CreateProcessNodeDto,
    ListProcessCategoryDto,
    ListProcessDto,
    MoveProcessNodeDto,
    NODE_MOVE_UP,
    ProcessCategoryIdDto,
    ProcessDetailDto,
    ProcessIdDto,
    ProcessNodeIdDto,
    UpdateProcessCategoryDto,
    UpdateProcessDto,
    UpdateProcessNodeDto,
} from '../../dto/process.dto';
import { getLogger } from '../../utils/logger.util';
import { recordOperation } from '../log';

// ============ 常量 ============

/** 正常状态 */
const STATUS_NORMAL = 1;
/** 停用状态(软删除) */
const STATUS_STOPPED = 2;

/**
 * 校验操作者是否为管理员,非管理员返回错误信息,管理员返回null
 * 沿用操作日志服务的权限校验模式(按请求者ID查角色,不抛异常)
 *
 * @param requesterId 操作者用户ID
 */
async function checkAdmin(requesterId: string): Promise<string | null> {
    const user = await AppDataSource.getRepository(User).findOne({
        where: { user_id: requesterId },
        select: ['role'],
    });
    if (!user) {
        return '用户不存在';
    }
    if (user.role !== 'admin') {
        return '无权限操作,仅管理员可维护流程资料';
    }
    return null;
}

/**
 * 解析"是否包含已停用"标记
 * 仅管理员生效;普通用户传入时静默忽略,仍只查正常状态
 *
 * @returns true-包含停用数据
 */
async function resolveIncludeStopped(
    userId: string | undefined,
    includeStopped?: number
): Promise<boolean> {
    if (includeStopped !== 1 || !userId) {
        return false;
    }
    const denyMsg = await checkAdmin(userId);
    return !denyMsg;
}

// ============ 响应结构定义 ============

/** 分类列表条目 */
interface CategoryListItem {
    category_id: string;
    category_name: string;
    status: number;
    create_time: string;
}

/** 分类列表响应 */
interface CategoryListResult {
    result: number;
    msg: string;
    datas?: { items: CategoryListItem[] };
}

/** 分类创建响应 */
interface CategoryCreateResult {
    result: number;
    msg: string;
    datas?: { category_id: string };
}

/** 分类操作类响应(修改/删除) */
interface CategoryOpResult {
    result: number;
    msg: string;
}

/** 流程列表条目 */
interface ProcessListItem {
    process_id: string;
    process_name: string;
    category_id: string;
    category_name: string | null;
    status: number;
    create_time: string;
}

/** 流程列表响应 */
interface ProcessListResult {
    result: number;
    msg: string;
    datas?: { total: number; items: ProcessListItem[] };
}

/** 流程创建响应 */
interface ProcessCreateResult {
    result: number;
    msg: string;
    datas?: { process_id: string };
}

/** 流程操作类响应(修改/删除) */
interface ProcessOpResult {
    result: number;
    msg: string;
}

/** 详情中的节点条目 */
interface NodeItem {
    node_id: string;
    node_name: string;
    description: string | null;
    image_id: string | null;
    /** 预览URL,文件缺失或无图时为空串 */
    image_url: string;
    sort: number;
}

/** 详情数据 */
interface ProcessDetailData {
    process_id: string;
    process_name: string;
    category_id: string;
    category_name: string | null;
    create_time: string;
    nodes: NodeItem[];
}

/** 详情响应 */
interface ProcessDetailResult {
    result: number;
    msg: string;
    datas?: ProcessDetailData;
}

/** 节点创建响应 */
interface NodeCreateResult {
    result: number;
    msg: string;
    datas?: { node_id: string };
}

// ============ 服务实现 ============

export class ProcessCategoryService {
    private categoryRepository = AppDataSource.getRepository(ProcessCategory);
    private processRepository = AppDataSource.getRepository(Process);
    private logger = getLogger('PROCESS_SERV');

    /**
     * 新建流程分类(POST /process/category/create)
     * - 仅管理员可操作
     * - 分类名在正常状态范围内唯一,重名返回错误
     *
     * @param dto 新建参数
     */
    async create(dto: CreateProcessCategoryDto): Promise<CategoryCreateResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id);
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const dup = await this.categoryRepository.findOne({
                where: { category_name: dto.category_name, status: STATUS_NORMAL },
            });
            if (dup) {
                return { result: 1, msg: '分类名称已存在' };
            }

            const now = new Date();
            const categoryId = v7().replace(/-/g, '');
            await this.categoryRepository.save(
                this.categoryRepository.create({
                    category_id: categoryId,
                    category_name: dto.category_name,
                    user_id: dto.user_id,
                    status: STATUS_NORMAL,
                    create_time: now,
                    update_time: now,
                })
            );
            this.logger.info('流程分类新建完成:', {
                category_id: categoryId,
                category_name: dto.category_name,
            });

            await recordOperation({
                operationType: 'PROCESS',
                operationCode: 'create_process_category',
                operationDesc: `新建流程分类「${dto.category_name}」`,
                operatorId: dto.user_id,
                targetType: 'process_category',
                targetId: categoryId,
                targetName: dto.category_name,
            });
            return { result: 0, msg: '创建成功', datas: { category_id: categoryId } };
        } catch (error) {
            this.logger.error('流程分类新建失败:', error);
            await recordOperation({
                operationType: 'PROCESS',
                operationCode: 'create_process_category',
                operationDesc: '新建流程分类失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetName: dto.category_name,
            });
            return { result: 1, msg: '新建失败' };
        }
    }

    /**
     * 修改流程分类(POST /process/category/update)
     * - 仅管理员可操作;仅正常状态分类可修改
     * - 改名后与自身之外的其他正常分类重名时返回错误
     *
     * @param dto 修改参数
     */
    async update(dto: UpdateProcessCategoryDto): Promise<CategoryOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id);
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const category = await this.categoryRepository.findOne({
                where: { category_id: dto.category_id, status: STATUS_NORMAL },
            });
            if (!category) {
                return { result: 1, msg: '流程分类不存在或已停用' };
            }

            const dup = await this.categoryRepository.findOne({
                where: { category_name: dto.category_name, status: STATUS_NORMAL },
            });
            if (dup && dup.category_id !== dto.category_id) {
                return { result: 1, msg: '分类名称已存在' };
            }

            await this.categoryRepository.update(
                { category_id: dto.category_id },
                { category_name: dto.category_name, update_time: new Date() }
            );
            this.logger.info('流程分类修改完成:', {
                category_id: dto.category_id,
                category_name: dto.category_name,
            });

            await recordOperation({
                operationType: 'PROCESS',
                operationCode: 'update_process_category',
                operationDesc: `修改流程分类「${category.category_name}」为「${dto.category_name}」`,
                operatorId: dto.user_id,
                targetType: 'process_category',
                targetId: dto.category_id,
                targetName: dto.category_name,
                oldValue: JSON.stringify({ category_name: category.category_name }),
                newValue: JSON.stringify({ category_name: dto.category_name }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('流程分类修改失败:', error);
            await recordOperation({
                operationType: 'PROCESS',
                operationCode: 'update_process_category',
                operationDesc: '修改流程分类失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetId: dto.category_id,
            });
            return { result: 1, msg: '修改失败' };
        }
    }

    /**
     * 停用流程分类(POST /process/category/delete,软删除)
     * - 仅管理员可操作
     * - 分类下存在正常状态流程时阻止停用,避免流程失去归属
     *
     * @param dto 分类ID与操作人
     */
    async delete(dto: ProcessCategoryIdDto): Promise<CategoryOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id);
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const category = await this.categoryRepository.findOne({
                where: { category_id: dto.category_id, status: STATUS_NORMAL },
            });
            if (!category) {
                return { result: 1, msg: '流程分类不存在或已停用' };
            }

            const usingProcess = await this.processRepository.findOne({
                where: { category_id: dto.category_id, status: STATUS_NORMAL },
            });
            if (usingProcess) {
                return { result: 1, msg: '该分类下存在正常状态的流程,无法停用' };
            }

            await this.categoryRepository.update(
                { category_id: dto.category_id },
                { status: STATUS_STOPPED, update_time: new Date() }
            );
            this.logger.info('流程分类停用完成:', { category_id: dto.category_id });

            await recordOperation({
                operationType: 'PROCESS',
                operationCode: 'delete_process_category',
                operationDesc: `停用流程分类「${category.category_name}」`,
                operatorId: dto.user_id,
                targetType: 'process_category',
                targetId: dto.category_id,
                targetName: category.category_name,
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('流程分类停用失败:', error);
            await recordOperation({
                operationType: 'PROCESS',
                operationCode: 'delete_process_category',
                operationDesc: '停用流程分类失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetId: dto.category_id,
            });
            return { result: 1, msg: '删除失败' };
        }
    }

    /**
     * 恢复已停用的流程分类(POST /process/category/restore)
     * - 仅管理员可操作
     * - 已是正常状态时幂等成功,不重复更新
     *
     * @param dto 分类ID与操作人
     */
    async restore(dto: ProcessCategoryIdDto): Promise<CategoryOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id);
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const category = await this.categoryRepository.findOne({
                where: { category_id: dto.category_id },
            });
            if (!category) {
                return { result: 1, msg: '流程分类不存在' };
            }
            if (category.status === STATUS_NORMAL) {
                return { result: 0, msg: 'success' };
            }

            await this.categoryRepository.update(
                { category_id: dto.category_id },
                { status: STATUS_NORMAL, update_time: new Date() }
            );
            this.logger.info('流程分类恢复完成:', { category_id: dto.category_id });

            await recordOperation({
                operationType: 'PROCESS',
                operationCode: 'restore_process_category',
                operationDesc: `恢复流程分类「${category.category_name}」`,
                operatorId: dto.user_id,
                targetType: 'process_category',
                targetId: dto.category_id,
                targetName: category.category_name,
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('流程分类恢复失败:', error);
            await recordOperation({
                operationType: 'PROCESS',
                operationCode: 'restore_process_category',
                operationDesc: '恢复流程分类失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetId: dto.category_id,
            });
            return { result: 1, msg: '恢复失败' };
        }
    }

    /**
     * 查询流程分类列表(GET /process/category/list)
     * - 不分页(分类数量少),按创建时间降序
     * - 默认只返回正常状态;管理员传 include_stopped=1 时返回含停用的全部分类
     * - 普通用户传 include_stopped 静默忽略,仍只返回正常状态
     *
     * @param dto 查询参数
     */
    async list(dto: ListProcessCategoryDto): Promise<CategoryListResult> {
        try {
            const includeStopped = await resolveIncludeStopped(dto.user_id, dto.include_stopped);

            const categories = await this.categoryRepository.find({
                where: includeStopped ? {} : { status: STATUS_NORMAL },
                order: { create_time: 'DESC' },
            });

            const items: CategoryListItem[] = categories.map((category) => ({
                category_id: category.category_id,
                category_name: category.category_name,
                status: category.status,
                create_time: category.create_time.toISOString().replace('T', ' ').slice(0, 19),
            }));
            return { result: 0, msg: 'success', datas: { items } };
        } catch (error) {
            this.logger.error('查询流程分类列表失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }
}

export class ProcessService {
    private processRepository = AppDataSource.getRepository(Process);
    private categoryRepository = AppDataSource.getRepository(ProcessCategory);
    private nodeRepository = AppDataSource.getRepository(ProcessNode);
    private logger = getLogger('PROCESS_SERV');

    /**
     * 新建流程(POST /process/create)
     * - 仅管理员可操作
     * - 分类必填,且必须是正常状态分类
     *
     * @param dto 新建参数
     */
    async create(dto: CreateProcessDto): Promise<ProcessCreateResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id);
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const category = await this.categoryRepository.findOne({
                where: { category_id: dto.category_id, status: STATUS_NORMAL },
            });
            if (!category) {
                return { result: 1, msg: '流程分类不存在或已停用' };
            }

            const now = new Date();
            const processId = v7().replace(/-/g, '');
            await this.processRepository.save(
                this.processRepository.create({
                    process_id: processId,
                    process_name: dto.process_name,
                    category_id: dto.category_id,
                    user_id: dto.user_id,
                    status: STATUS_NORMAL,
                    create_time: now,
                    update_time: now,
                })
            );
            this.logger.info('流程新建完成:', {
                process_id: processId,
                process_name: dto.process_name,
            });

            await recordOperation({
                operationType: 'PROCESS',
                operationCode: 'create_process',
                operationDesc: `新建流程「${dto.process_name}」`,
                operatorId: dto.user_id,
                targetType: 'process',
                targetId: processId,
                targetName: dto.process_name,
            });
            return { result: 0, msg: '创建成功', datas: { process_id: processId } };
        } catch (error) {
            this.logger.error('流程新建失败:', error);
            await recordOperation({
                operationType: 'PROCESS',
                operationCode: 'create_process',
                operationDesc: '新建流程失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetName: dto.process_name,
            });
            return { result: 1, msg: '新建失败' };
        }
    }

    /**
     * 修改流程(POST /process/update)
     * - 仅管理员可操作;仅正常状态流程可修改
     * - 业务字段可选,仅更新传入字段;更换分类时校验目标分类为正常状态
     *
     * @param dto 修改参数
     */
    async update(dto: UpdateProcessDto): Promise<ProcessOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id);
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const process = await this.processRepository.findOne({
                where: { process_id: dto.process_id, status: STATUS_NORMAL },
            });
            if (!process) {
                return { result: 1, msg: '流程不存在或已停用' };
            }

            if (dto.category_id) {
                const category = await this.categoryRepository.findOne({
                    where: { category_id: dto.category_id, status: STATUS_NORMAL },
                });
                if (!category) {
                    return { result: 1, msg: '流程分类不存在或已停用' };
                }
            }

            // 仅更新传入字段
            const updateData: Partial<Process> = { update_time: new Date() };
            if (dto.process_name) {
                updateData.process_name = dto.process_name;
            }
            if (dto.category_id) {
                updateData.category_id = dto.category_id;
            }
            await this.processRepository.update({ process_id: dto.process_id }, updateData);
            this.logger.info('流程修改完成:', { process_id: dto.process_id });

            await recordOperation({
                operationType: 'PROCESS',
                operationCode: 'update_process',
                operationDesc: `修改流程「${process.process_name}」`,
                operatorId: dto.user_id,
                targetType: 'process',
                targetId: dto.process_id,
                targetName: process.process_name,
                oldValue: JSON.stringify({
                    process_name: process.process_name,
                    category_id: process.category_id,
                }),
                newValue: JSON.stringify({
                    process_name: dto.process_name ?? process.process_name,
                    category_id: dto.category_id ?? process.category_id,
                }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('流程修改失败:', error);
            await recordOperation({
                operationType: 'PROCESS',
                operationCode: 'update_process',
                operationDesc: '修改流程失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetId: dto.process_id,
            });
            return { result: 1, msg: '修改失败' };
        }
    }

    /**
     * 停用流程(POST /process/delete,软删除)
     * - 仅管理员可操作;流程停用后整体(含节点)不再展示,节点行数据不动
     *
     * @param dto 流程ID与操作人
     */
    async delete(dto: ProcessIdDto): Promise<ProcessOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id);
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const process = await this.processRepository.findOne({
                where: { process_id: dto.process_id, status: STATUS_NORMAL },
            });
            if (!process) {
                return { result: 1, msg: '流程不存在或已停用' };
            }

            await this.processRepository.update(
                { process_id: dto.process_id },
                { status: STATUS_STOPPED, update_time: new Date() }
            );
            this.logger.info('流程停用完成:', { process_id: dto.process_id });

            await recordOperation({
                operationType: 'PROCESS',
                operationCode: 'delete_process',
                operationDesc: `停用流程「${process.process_name}」`,
                operatorId: dto.user_id,
                targetType: 'process',
                targetId: dto.process_id,
                targetName: process.process_name,
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('流程停用失败:', error);
            await recordOperation({
                operationType: 'PROCESS',
                operationCode: 'delete_process',
                operationDesc: '停用流程失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetId: dto.process_id,
            });
            return { result: 1, msg: '删除失败' };
        }
    }

    /**
     * 恢复已停用的流程(POST /process/restore)
     * - 仅管理员可操作
     * - 已是正常状态时幂等成功,不重复更新
     *
     * @param dto 流程ID与操作人
     */
    async restore(dto: ProcessIdDto): Promise<ProcessOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id);
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const process = await this.processRepository.findOne({
                where: { process_id: dto.process_id },
            });
            if (!process) {
                return { result: 1, msg: '流程不存在' };
            }
            if (process.status === STATUS_NORMAL) {
                return { result: 0, msg: 'success' };
            }

            await this.processRepository.update(
                { process_id: dto.process_id },
                { status: STATUS_NORMAL, update_time: new Date() }
            );
            this.logger.info('流程恢复完成:', { process_id: dto.process_id });

            await recordOperation({
                operationType: 'PROCESS',
                operationCode: 'restore_process',
                operationDesc: `恢复流程「${process.process_name}」`,
                operatorId: dto.user_id,
                targetType: 'process',
                targetId: dto.process_id,
                targetName: process.process_name,
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('流程恢复失败:', error);
            await recordOperation({
                operationType: 'PROCESS',
                operationCode: 'restore_process',
                operationDesc: '恢复流程失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetId: dto.process_id,
            });
            return { result: 1, msg: '恢复失败' };
        }
    }

    /**
     * 分页查询流程列表(GET /process/list)
     * - 默认只查正常状态;管理员传 include_stopped=1 时含停用流程
     * - 支持分类筛选、名称模糊搜索
     * - 按创建时间降序
     *
     * @param dto 分页与筛选参数
     */
    async list(dto: ListProcessDto): Promise<ProcessListResult> {
        try {
            const includeStopped = await resolveIncludeStopped(dto.user_id, dto.include_stopped);

            const queryBuilder = this.processRepository
                .createQueryBuilder('process')
                .select([
                    'process.process_id AS process_id',
                    'process.process_name AS process_name',
                    'process.category_id AS category_id',
                    'process.status AS status',
                    "to_char(process.create_time, 'YYYY-MM-DD HH24:MI:SS') AS create_time",
                ]);

            if (!includeStopped) {
                queryBuilder.where('process.status = :status', { status: STATUS_NORMAL });
            }
            if (dto.category_id) {
                queryBuilder.andWhere('process.category_id = :categoryId', {
                    categoryId: dto.category_id,
                });
            }
            if (dto.keyword) {
                queryBuilder.andWhere('process.process_name LIKE :keyword', {
                    keyword: `%${dto.keyword}%`,
                });
            }

            const total = await queryBuilder.getCount();
            const rows = await queryBuilder
                .orderBy('process.create_time', 'DESC')
                .limit(dto.pageSize)
                .offset((dto.pageIndex - 1) * dto.pageSize)
                .getRawMany<{
                    process_id: string;
                    process_name: string;
                    category_id: string;
                    status: number;
                    create_time: string;
                }>();

            // 批量补分类名
            const categoryMap = await this.loadCategoryNames(rows.map((row) => row.category_id));
            const items: ProcessListItem[] = rows.map((row) => ({
                process_id: row.process_id,
                process_name: row.process_name,
                category_id: row.category_id,
                category_name: categoryMap.get(row.category_id) ?? null,
                status: row.status,
                create_time: row.create_time,
            }));

            return { result: 0, msg: 'success', datas: { total, items } };
        } catch (error) {
            this.logger.error('查询流程列表失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    /**
     * 查询流程详情(GET /process/detail)
     * - 只查正常状态流程;节点按排序号升序,仅含正常节点
     * - 返回流程信息与完整节点列表
     *
     * @param dto 流程ID
     */
    async detail(dto: ProcessDetailDto): Promise<ProcessDetailResult> {
        try {
            const process = await this.processRepository.findOne({
                where: { process_id: dto.process_id, status: STATUS_NORMAL },
            });
            if (!process) {
                return { result: 1, msg: '流程不存在或已停用' };
            }

            const [category, nodes] = await Promise.all([
                this.categoryRepository.findOne({
                    where: { category_id: process.category_id },
                }),
                this.nodeRepository.find({
                    where: { process_id: process.process_id, status: STATUS_NORMAL },
                    order: { sort: 'ASC' },
                }),
            ]);

            // 批量解析节点图片的预览URL
            const imageUrlMap = await this.loadImageUrls(nodes);

            const datas: ProcessDetailData = {
                process_id: process.process_id,
                process_name: process.process_name,
                category_id: process.category_id,
                category_name: category?.category_name ?? null,
                create_time: process.create_time.toISOString().replace('T', ' ').slice(0, 19),
                nodes: nodes.map((node) => ({
                    node_id: node.node_id,
                    node_name: node.node_name,
                    description: node.description,
                    image_id: node.image_id,
                    image_url: imageUrlMap.get(node.node_id) ?? '',
                    sort: node.sort,
                })),
            };
            return { result: 0, msg: 'success', datas };
        } catch (error) {
            this.logger.error('查询流程详情失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    /**
     * 新增流程节点(POST /process/node/create)
     * - 仅管理员可操作;所属流程必须为正常状态
     * - 新节点追加到流程末尾(排序号=当前正常节点最大排序号+1)
     *
     * @param dto 新增参数
     */
    async createNode(dto: CreateProcessNodeDto): Promise<NodeCreateResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id);
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const process = await this.processRepository.findOne({
                where: { process_id: dto.process_id, status: STATUS_NORMAL },
            });
            if (!process) {
                return { result: 1, msg: '流程不存在或已停用' };
            }

            // 取当前最大排序号,新节点追加到末尾
            const lastNode = await this.nodeRepository.findOne({
                where: { process_id: dto.process_id, status: STATUS_NORMAL },
                order: { sort: 'DESC' },
            });
            const sort = (lastNode?.sort ?? 0) + 1;

            const now = new Date();
            const nodeId = v7().replace(/-/g, '');
            await this.nodeRepository.save(
                this.nodeRepository.create({
                    node_id: nodeId,
                    process_id: dto.process_id,
                    node_name: dto.node_name,
                    description: dto.description ?? null,
                    image_id: dto.image_id ?? null,
                    sort,
                    user_id: dto.user_id,
                    status: STATUS_NORMAL,
                    create_time: now,
                    update_time: now,
                })
            );
            this.logger.info('流程节点新增完成:', {
                node_id: nodeId,
                process_id: dto.process_id,
                sort,
            });

            await recordOperation({
                operationType: 'PROCESS',
                operationCode: 'create_process_node',
                operationDesc: `流程「${process.process_name}」新增节点「${dto.node_name}」`,
                operatorId: dto.user_id,
                targetType: 'process_node',
                targetId: nodeId,
                targetName: dto.node_name,
            });
            return { result: 0, msg: '创建成功', datas: { node_id: nodeId } };
        } catch (error) {
            this.logger.error('流程节点新增失败:', error);
            await recordOperation({
                operationType: 'PROCESS',
                operationCode: 'create_process_node',
                operationDesc: '流程节点新增失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetId: dto.process_id,
            });
            return { result: 1, msg: '新增失败' };
        }
    }

    /**
     * 修改流程节点(POST /process/node/update)
     * - 仅管理员可操作;仅正常状态节点可修改
     * - 业务字段可选,仅更新传入字段;description 传入空串表示清空说明
     *
     * @param dto 修改参数
     */
    async updateNode(dto: UpdateProcessNodeDto): Promise<ProcessOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id);
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const node = await this.nodeRepository.findOne({
                where: { node_id: dto.node_id, status: STATUS_NORMAL },
            });
            if (!node) {
                return { result: 1, msg: '流程节点不存在或已停用' };
            }

            // 仅更新传入字段(description/image_id 用 !== undefined 判断,支持传空串清空)
            const updateData: Partial<ProcessNode> = { update_time: new Date() };
            if (dto.node_name) {
                updateData.node_name = dto.node_name;
            }
            if (dto.description !== undefined) {
                updateData.description = dto.description;
            }
            if (dto.image_id !== undefined) {
                updateData.image_id = dto.image_id || null;
            }
            await this.nodeRepository.update({ node_id: dto.node_id }, updateData);
            this.logger.info('流程节点修改完成:', { node_id: dto.node_id });

            await recordOperation({
                operationType: 'PROCESS',
                operationCode: 'update_process_node',
                operationDesc: `修改流程节点「${node.node_name}」`,
                operatorId: dto.user_id,
                targetType: 'process_node',
                targetId: dto.node_id,
                targetName: node.node_name,
                oldValue: JSON.stringify({
                    node_name: node.node_name,
                    description: node.description,
                    image_id: node.image_id,
                }),
                newValue: JSON.stringify({
                    node_name: dto.node_name ?? node.node_name,
                    description: dto.description !== undefined ? dto.description : node.description,
                    image_id: dto.image_id !== undefined ? dto.image_id || null : node.image_id,
                }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('流程节点修改失败:', error);
            await recordOperation({
                operationType: 'PROCESS',
                operationCode: 'update_process_node',
                operationDesc: '流程节点修改失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetId: dto.node_id,
            });
            return { result: 1, msg: '修改失败' };
        }
    }

    /**
     * 停用流程节点(POST /process/node/delete,软删除)
     * - 仅管理员可操作;停用后从流程展示中移除,排序号留空洞不重排
     *
     * @param dto 节点ID与操作人
     */
    async deleteNode(dto: ProcessNodeIdDto): Promise<ProcessOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id);
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const node = await this.nodeRepository.findOne({
                where: { node_id: dto.node_id, status: STATUS_NORMAL },
            });
            if (!node) {
                return { result: 1, msg: '流程节点不存在或已停用' };
            }

            await this.nodeRepository.update(
                { node_id: dto.node_id },
                { status: STATUS_STOPPED, update_time: new Date() }
            );
            this.logger.info('流程节点停用完成:', { node_id: dto.node_id });

            await recordOperation({
                operationType: 'PROCESS',
                operationCode: 'delete_process_node',
                operationDesc: `停用流程节点「${node.node_name}」`,
                operatorId: dto.user_id,
                targetType: 'process_node',
                targetId: dto.node_id,
                targetName: node.node_name,
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('流程节点停用失败:', error);
            await recordOperation({
                operationType: 'PROCESS',
                operationCode: 'delete_process_node',
                operationDesc: '流程节点停用失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetId: dto.node_id,
            });
            return { result: 1, msg: '删除失败' };
        }
    }

    /**
     * 移动流程节点(POST /process/node/move)
     * - 仅管理员可操作;上移/下移与相邻的正常节点交换排序号
     * - 已在最前/最后时返回错误,不做循环移动
     *
     * @param dto 节点ID、移动方向与操作人
     */
    async moveNode(dto: MoveProcessNodeDto): Promise<ProcessOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id);
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const node = await this.nodeRepository.findOne({
                where: { node_id: dto.node_id, status: STATUS_NORMAL },
            });
            if (!node) {
                return { result: 1, msg: '流程节点不存在或已停用' };
            }

            // 正常节点按排序号升序排列,与相邻节点交换
            const nodes = await this.nodeRepository.find({
                where: { process_id: node.process_id, status: STATUS_NORMAL },
                order: { sort: 'ASC' },
            });
            const index = nodes.findIndex((item) => item.node_id === node.node_id);
            if (index < 0) {
                return { result: 1, msg: '流程节点不存在或已停用' };
            }

            const targetIndex = dto.direction === NODE_MOVE_UP ? index - 1 : index + 1;
            if (targetIndex < 0) {
                return { result: 1, msg: '节点已在最前,无法上移' };
            }
            if (targetIndex >= nodes.length) {
                return { result: 1, msg: '节点已在最后,无法下移' };
            }

            const target = nodes[targetIndex];
            const now = new Date();
            await this.nodeRepository.update(
                { node_id: node.node_id },
                { sort: target.sort, update_time: now }
            );
            await this.nodeRepository.update(
                { node_id: target.node_id },
                { sort: node.sort, update_time: now }
            );
            this.logger.info('流程节点移动完成:', {
                node_id: node.node_id,
                direction: dto.direction,
            });

            await recordOperation({
                operationType: 'PROCESS',
                operationCode: 'move_process_node',
                operationDesc: `移动流程节点「${node.node_name}」${dto.direction === NODE_MOVE_UP ? '上移' : '下移'}`,
                operatorId: dto.user_id,
                targetType: 'process_node',
                targetId: node.node_id,
                targetName: node.node_name,
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('流程节点移动失败:', error);
            await recordOperation({
                operationType: 'PROCESS',
                operationCode: 'move_process_node',
                operationDesc: '流程节点移动失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
            });
            return { result: 1, msg: '操作失败' };
        }
    }

    /**
     * 批量查询分类名称(自动去空)
     *
     * @param categoryIds 分类ID列表(可含 null/undefined)
     * @returns category_id → category_name 映射
     */
    private async loadCategoryNames(
        categoryIds: (string | null | undefined)[]
    ): Promise<Map<string, string>> {
        const ids = [...new Set(categoryIds.filter((id): id is string => !!id))];
        const map = new Map<string, string>();
        if (ids.length === 0) {
            return map;
        }
        const categories = await this.categoryRepository.find({ where: { category_id: In(ids) } });
        for (const category of categories) {
            map.set(category.category_id, category.category_name);
        }
        return map;
    }

    /**
     * 批量解析节点的图片预览URL
     * 收集全部图片 relation_id,一次查询文件表后按节点生成;
     * 文件缺失或节点无图时对应 URL 为空串
     *
     * @param nodes 节点列表
     * @returns node_id → 预览URL 映射
     */
    private async loadImageUrls(nodes: ProcessNode[]): Promise<Map<string, string>> {
        const map = new Map<string, string>();
        const relationIds = [
            ...new Set(nodes.map((node) => node.image_id).filter((id): id is string => !!id)),
        ];
        if (relationIds.length === 0) {
            return map;
        }

        const files = await AppDataSource.getRepository(MinioFile).find({
            where: { relation_id: In(relationIds) },
            select: ['relation_id', 'object_name'],
        });
        const objectNameMap = new Map(files.map((file) => [file.relation_id, file.object_name]));

        for (const node of nodes) {
            map.set(node.node_id, generateFileUrl(objectNameMap.get(node.image_id ?? '') ?? ''));
        }
        return map;
    }
}
