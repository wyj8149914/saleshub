import { v7 } from 'uuid';
import { AppDataSource } from '../../config/database.config';
import { Process } from '../../entity/process.entity';
import { ProcessCategory } from '../../entity/processCategory.entity';
import { ExperienceRecord } from '../../entity/experience.entity';
import { checkAdmin, resolveIncludeStopped } from '../common';
import { NODE_MOVE_UP } from '../../dto/process.dto';
import {
    CATEGORY_TYPE_EXPERIENCE,
    CATEGORY_TYPE_PROCESS,
    CreateProcessCategoryDto,
    ListProcessCategoryDto,
    MoveProcessCategoryDto,
    ProcessCategoryIdDto,
    UpdateProcessCategoryDto,
} from '../../dto/processCategory.dto';
import { getLogger } from '../../utils/logger.util';
import { recordOperation } from '../log';
import { CommonStatus } from '../../interfaces/common.enum';

/** 非管理员操作流程分类的拒绝文案 */
const ADMIN_DENY_MSG = '无权限操作,仅管理员可维护流程资料';

/**
 * 按分类类型返回展示名称(用于日志与提示文案)
 *
 * @param categoryType 分类类型:1-流程分类,2-经验分类
 */
function categoryTypeLabel(categoryType: number): string {
    return categoryType === CATEGORY_TYPE_EXPERIENCE ? '经验分类' : '流程分类';
}

// ============ 响应结构定义 ============

/** 分类列表条目 */
interface CategoryListItem {
    category_id: string;
    category_name: string;
    /** 分类类型:1-流程分类,2-经验分类 */
    category_type: number;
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

// ============ 服务实现 ============

export class ProcessCategoryService {
    private categoryRepository = AppDataSource.getRepository(ProcessCategory);
    private processRepository = AppDataSource.getRepository(Process);
    private experienceRecordRepository = AppDataSource.getRepository(ExperienceRecord);
    private logger = getLogger('PROCESS_SERV');

    /**
     * 新建流程分类(POST /process/category/create)
     * - 仅管理员可操作
     * - 分类名在正常状态且同类型范围内唯一,重名返回错误
     *
     * @param dto 新建参数
     */
    async create(dto: CreateProcessCategoryDto): Promise<CategoryCreateResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, ADMIN_DENY_MSG);
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const categoryType = dto.category_type ?? CATEGORY_TYPE_PROCESS;
            const dup = await this.categoryRepository.findOne({
                where: {
                    category_name: dto.category_name,
                    status: CommonStatus.Normal,
                    category_type: categoryType,
                },
            });
            if (dup) {
                return { result: 1, msg: '分类名称已存在' };
            }

            // 排序号追加到同类型正常分类末尾
            const lastCategory = await this.categoryRepository.findOne({
                where: { status: CommonStatus.Normal, category_type: categoryType },
                order: { sort: 'DESC' },
            });
            const sort = (lastCategory?.sort ?? 0) + 1;

            const now = new Date();
            const categoryId = v7().replace(/-/g, '');
            await this.categoryRepository.save(
                this.categoryRepository.create({
                    category_id: categoryId,
                    category_name: dto.category_name,
                    category_type: categoryType,
                    sort,
                    user_id: dto.user_id,
                    status: CommonStatus.Normal,
                    create_time: now,
                    update_time: now,
                })
            );
            this.logger.info('流程分类新建完成:', {
                category_id: categoryId,
                category_name: dto.category_name,
                category_type: categoryType,
            });

            await recordOperation({
                operationType: 'PROCESS',
                operationCode: 'create_process_category',
                operationDesc: `新建${categoryTypeLabel(categoryType)}「${dto.category_name}」`,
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
            const denyMsg = await checkAdmin(dto.user_id, ADMIN_DENY_MSG);
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const category = await this.categoryRepository.findOne({
                where: { category_id: dto.category_id, status: CommonStatus.Normal },
            });
            if (!category) {
                return { result: 1, msg: '流程分类不存在或已停用' };
            }

            const dup = await this.categoryRepository.findOne({
                where: {
                    category_name: dto.category_name,
                    status: CommonStatus.Normal,
                    // 重名校验按分类自身类型限定范围(类型创建后不可变更)
                    category_type: category.category_type,
                },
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
     * - 分类下存在正常状态的归属数据时阻止停用(流程分类查流程,经验分类查经验记录),避免数据失去归属
     *
     * @param dto 分类ID与操作人
     */
    async delete(dto: ProcessCategoryIdDto): Promise<CategoryOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, ADMIN_DENY_MSG);
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const category = await this.categoryRepository.findOne({
                where: { category_id: dto.category_id, status: CommonStatus.Normal },
            });
            if (!category) {
                return { result: 1, msg: '流程分类不存在或已停用' };
            }

            // 按分类类型检查归层数据:经验分类查经验记录,流程分类查流程
            if (category.category_type === CATEGORY_TYPE_EXPERIENCE) {
                const usingRecord = await this.experienceRecordRepository.findOne({
                    where: { category_id: dto.category_id, status: CommonStatus.Normal },
                });
                if (usingRecord) {
                    return { result: 1, msg: '该分类下存在正常状态的经验记录,无法停用' };
                }
            } else {
                const usingProcess = await this.processRepository.findOne({
                    where: { category_id: dto.category_id, status: CommonStatus.Normal },
                });
                if (usingProcess) {
                    return { result: 1, msg: '该分类下存在正常状态的流程,无法停用' };
                }
            }

            await this.categoryRepository.update(
                { category_id: dto.category_id },
                { status: CommonStatus.Disabled, update_time: new Date() }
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
            const denyMsg = await checkAdmin(dto.user_id, ADMIN_DENY_MSG);
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const category = await this.categoryRepository.findOne({
                where: { category_id: dto.category_id },
            });
            if (!category) {
                return { result: 1, msg: '流程分类不存在' };
            }
            if (category.status === CommonStatus.Normal) {
                return { result: 0, msg: 'success' };
            }

            await this.categoryRepository.update(
                { category_id: dto.category_id },
                { status: CommonStatus.Normal, update_time: new Date() }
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
     * 移动流程分类(POST /process/category/move)
     * - 仅管理员可操作;上移/下移与相邻的同类型正常分类交换排序号
     * - 已在最前/最后时返回错误,不做循环移动
     *
     * @param dto 分类ID、移动方向与操作人
     */
    async move(dto: MoveProcessCategoryDto): Promise<CategoryOpResult> {
        try {
            const denyMsg = await checkAdmin(dto.user_id, ADMIN_DENY_MSG);
            if (denyMsg) {
                return { result: 1, msg: denyMsg };
            }

            const category = await this.categoryRepository.findOne({
                where: { category_id: dto.category_id, status: CommonStatus.Normal },
            });
            if (!category) {
                return { result: 1, msg: '流程分类不存在或已停用' };
            }

            // 同类型正常分类按排序号升序排列,与相邻分类交换
            const categories = await this.categoryRepository.find({
                where: { status: CommonStatus.Normal, category_type: category.category_type },
                order: { sort: 'ASC' },
            });
            const index = categories.findIndex((item) => item.category_id === category.category_id);
            if (index < 0) {
                return { result: 1, msg: '流程分类不存在或已停用' };
            }

            const targetIndex = dto.direction === NODE_MOVE_UP ? index - 1 : index + 1;
            if (targetIndex < 0) {
                return { result: 1, msg: '分类已在最前,无法上移' };
            }
            if (targetIndex >= categories.length) {
                return { result: 1, msg: '分类已在最后,无法下移' };
            }

            const target = categories[targetIndex];
            const now = new Date();
            await this.categoryRepository.update(
                { category_id: category.category_id },
                { sort: target.sort, update_time: now }
            );
            await this.categoryRepository.update(
                { category_id: target.category_id },
                { sort: category.sort, update_time: now }
            );
            this.logger.info('流程分类移动完成:', {
                category_id: category.category_id,
                direction: dto.direction,
            });

            await recordOperation({
                operationType: 'PROCESS',
                operationCode: 'move_process_category',
                operationDesc: `移动${categoryTypeLabel(category.category_type)}「${category.category_name}」${dto.direction === NODE_MOVE_UP ? '上移' : '下移'}`,
                operatorId: dto.user_id,
                targetType: 'process_category',
                targetId: category.category_id,
                targetName: category.category_name,
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('流程分类移动失败:', error);
            await recordOperation({
                operationType: 'PROCESS',
                operationCode: 'move_process_category',
                operationDesc: '移动流程分类失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetId: dto.category_id,
            });
            return { result: 1, msg: '操作失败' };
        }
    }

    /**
     * 查询流程分类列表(GET /process/category/list)
     * - 不分页(分类数量少),按创建时间降序
     * - 默认只返回正常状态;管理员传 include_stopped=1 时返回含停用的全部分类
     * - 普通用户传 include_stopped 静默忽略,仍只返回正常状态
     * - 可按分类类型过滤(1-流程分类,2-经验分类),不传则返回全部类型
     *
     * @param dto 查询参数
     */
    async list(dto: ListProcessCategoryDto): Promise<CategoryListResult> {
        try {
            const includeStopped = await resolveIncludeStopped(dto.user_id, dto.include_stopped);

            const where: Record<string, number> = includeStopped
                ? {}
                : { status: CommonStatus.Normal };
            if (dto.category_type) {
                where.category_type = dto.category_type;
            }

            const categories = await this.categoryRepository.find({
                where,
                order: { sort: 'ASC', create_time: 'DESC' },
            });

            const items: CategoryListItem[] = categories.map((category) => ({
                category_id: category.category_id,
                category_name: category.category_name,
                category_type: category.category_type,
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
