import { In } from 'typeorm';
import { v7 } from 'uuid';
import { AppDataSource } from '../../config/database.config';
import { generateFileUrl } from '../../config/minio.config';
import { MinioFile } from '../../entity/file.entity';
import { User } from '../../entity/user.entity';
import { ProcessCategory } from '../../entity/processCategory.entity';
import { ExperienceRecord } from '../../entity/experience.entity';
import { CATEGORY_TYPE_EXPERIENCE } from '../../dto/processCategory.dto';
import {
    CreateExperienceDto,
    ExperienceIdDto,
    ListExperienceDto,
    UpdateExperienceDto,
} from '../../dto/experience.dto';
import { getLogger } from '../../utils/logger.util';
import { recordOperation } from '../log';
import { CommonStatus } from '../../interfaces/common.enum';

// ============ 常量 ============

// ============ 响应结构定义 ============

/** 经验记录列表条目 */
interface ExperienceListItem {
    experience_id: string;
    category_id: string;
    /** 分类名称,分类被删等异常时为null */
    category_name: string | null;
    description: string;
    image_id: string | null;
    /** 预览URL,文件缺失或无图时为空串 */
    image_url: string;
    /** 记录人姓名,用户不存在时为null */
    recorder: string | null;
    create_time: string;
}

/** 经验记录列表响应 */
interface ExperienceListResult {
    result: number;
    msg: string;
    datas?: { total: number; items: ExperienceListItem[] };
}

/** 经验记录创建响应 */
interface ExperienceCreateResult {
    result: number;
    msg: string;
    datas?: { experience_id: string };
}

/** 经验记录操作类响应(修改/删除) */
interface ExperienceOpResult {
    result: number;
    msg: string;
}

// ============ 服务实现 ============

/**
 * 经验记录服务
 *
 * 流程管理下的经验沉淀:所有人可增删改(无管理员限制),
 * 记录人取创建时的登录用户,记录时间取创建时间;分类必须是经验分类
 */
export class ExperienceService {
    private recordRepository = AppDataSource.getRepository(ExperienceRecord);
    private categoryRepository = AppDataSource.getRepository(ProcessCategory);
    private logger = getLogger('EXPERIENCE_SERV');

    /**
     * 新建经验记录(POST /experience/create)
     * - 所有人可操作
     * - 分类必须是正常状态的经验分类(category_type=2)
     *
     * @param dto 新建参数
     */
    async create(dto: CreateExperienceDto): Promise<ExperienceCreateResult> {
        try {
            const category = await this.categoryRepository.findOne({
                where: { category_id: dto.category_id, status: CommonStatus.Normal },
            });
            if (!category) {
                return { result: 1, msg: '经验分类不存在或已停用' };
            }
            if (category.category_type !== CATEGORY_TYPE_EXPERIENCE) {
                return { result: 1, msg: '所选分类不是经验分类,请选择经验分类' };
            }

            const now = new Date();
            const experienceId = v7().replace(/-/g, '');
            await this.recordRepository.save(
                this.recordRepository.create({
                    experience_id: experienceId,
                    category_id: dto.category_id,
                    description: dto.description,
                    image_id: dto.image_id ?? null,
                    user_id: dto.user_id,
                    status: CommonStatus.Normal,
                    create_time: now,
                    update_time: now,
                })
            );
            this.logger.info('经验记录新建完成:', {
                experience_id: experienceId,
                category_id: dto.category_id,
            });

            await recordOperation({
                operationType: 'EXPERIENCE',
                operationCode: 'create_experience',
                operationDesc: '新建经验记录',
                operatorId: dto.user_id,
                targetType: 'experience_record',
                targetId: experienceId,
            });
            return { result: 0, msg: '创建成功', datas: { experience_id: experienceId } };
        } catch (error) {
            this.logger.error('经验记录新建失败:', error);
            await recordOperation({
                operationType: 'EXPERIENCE',
                operationCode: 'create_experience',
                operationDesc: '新建经验记录失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
            });
            return { result: 1, msg: '新建失败' };
        }
    }

    /**
     * 修改经验记录(POST /experience/update)
     * - 所有人可操作;仅正常状态记录可修改
     * - 业务字段可选,仅更新传入字段;image_id 传入空串表示清空图片
     * - 更换分类时校验目标分类为正常状态经验分类
     *
     * @param dto 修改参数
     */
    async update(dto: UpdateExperienceDto): Promise<ExperienceOpResult> {
        try {
            const record = await this.recordRepository.findOne({
                where: { experience_id: dto.experience_id, status: CommonStatus.Normal },
            });
            if (!record) {
                return { result: 1, msg: '经验记录不存在或已停用' };
            }

            if (dto.category_id) {
                const category = await this.categoryRepository.findOne({
                    where: { category_id: dto.category_id, status: CommonStatus.Normal },
                });
                if (!category) {
                    return { result: 1, msg: '经验分类不存在或已停用' };
                }
                if (category.category_type !== CATEGORY_TYPE_EXPERIENCE) {
                    return { result: 1, msg: '所选分类不是经验分类,请选择经验分类' };
                }
            }

            // 仅更新传入字段(image_id 用 !== undefined 判断,支持传空串清空)
            const updateData: Partial<ExperienceRecord> = { update_time: new Date() };
            if (dto.category_id) {
                updateData.category_id = dto.category_id;
            }
            if (dto.description) {
                updateData.description = dto.description;
            }
            if (dto.image_id !== undefined) {
                updateData.image_id = dto.image_id || null;
            }
            await this.recordRepository.update({ experience_id: dto.experience_id }, updateData);
            this.logger.info('经验记录修改完成:', { experience_id: dto.experience_id });

            await recordOperation({
                operationType: 'EXPERIENCE',
                operationCode: 'update_experience',
                operationDesc: '修改经验记录',
                operatorId: dto.user_id,
                targetType: 'experience_record',
                targetId: dto.experience_id,
                oldValue: JSON.stringify({
                    category_id: record.category_id,
                    description: record.description,
                    image_id: record.image_id,
                }),
                newValue: JSON.stringify({
                    category_id: dto.category_id ?? record.category_id,
                    description: dto.description ?? record.description,
                    image_id: dto.image_id !== undefined ? dto.image_id || null : record.image_id,
                }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('经验记录修改失败:', error);
            await recordOperation({
                operationType: 'EXPERIENCE',
                operationCode: 'update_experience',
                operationDesc: '修改经验记录失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetId: dto.experience_id,
            });
            return { result: 1, msg: '修改失败' };
        }
    }

    /**
     * 删除经验记录(POST /experience/delete,软删除)
     * - 所有人可操作;删除后列表不再展示
     *
     * @param dto 记录ID与操作人
     */
    async delete(dto: ExperienceIdDto): Promise<ExperienceOpResult> {
        try {
            const record = await this.recordRepository.findOne({
                where: { experience_id: dto.experience_id, status: CommonStatus.Normal },
            });
            if (!record) {
                return { result: 1, msg: '经验记录不存在或已停用' };
            }

            await this.recordRepository.update(
                { experience_id: dto.experience_id },
                { status: CommonStatus.Disabled, update_time: new Date() }
            );
            this.logger.info('经验记录删除完成:', { experience_id: dto.experience_id });

            await recordOperation({
                operationType: 'EXPERIENCE',
                operationCode: 'delete_experience',
                operationDesc: '删除经验记录',
                operatorId: dto.user_id,
                targetType: 'experience_record',
                targetId: dto.experience_id,
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('经验记录删除失败:', error);
            await recordOperation({
                operationType: 'EXPERIENCE',
                operationCode: 'delete_experience',
                operationDesc: '删除经验记录失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetId: dto.experience_id,
            });
            return { result: 1, msg: '删除失败' };
        }
    }

    /**
     * 分页查询经验记录列表(GET /experience/list)
     * - 只查正常状态,按创建时间降序
     * - 支持分类筛选、描述关键字模糊搜索
     * - 批量补分类名、图片预览URL与记录人姓名
     *
     * @param dto 分页与筛选参数
     */
    async list(dto: ListExperienceDto): Promise<ExperienceListResult> {
        try {
            const queryBuilder = this.recordRepository
                .createQueryBuilder('experience')
                .select([
                    'experience.experience_id AS experience_id',
                    'experience.category_id AS category_id',
                    'experience.description AS description',
                    'experience.image_id AS image_id',
                    'experience.user_id AS user_id',
                    "to_char(experience.create_time, 'YYYY-MM-DD HH24:MI:SS') AS create_time",
                ])
                .where('experience.status = :status', { status: CommonStatus.Normal });

            if (dto.category_id) {
                queryBuilder.andWhere('experience.category_id = :categoryId', {
                    categoryId: dto.category_id,
                });
            }
            if (dto.keyword) {
                queryBuilder.andWhere('experience.description LIKE :keyword', {
                    keyword: `%${dto.keyword}%`,
                });
            }

            const total = await queryBuilder.getCount();
            const rows = await queryBuilder
                .orderBy('experience.create_time', 'DESC')
                .limit(dto.pageSize)
                .offset((dto.pageIndex - 1) * dto.pageSize)
                .getRawMany<{
                    experience_id: string;
                    category_id: string;
                    description: string;
                    image_id: string | null;
                    user_id: string;
                    create_time: string;
                }>();

            // 批量补分类名、图片URL与记录人姓名
            const [categoryMap, imageUrlMap, recorderMap] = await Promise.all([
                this.loadCategoryNames(rows.map((row) => row.category_id)),
                this.loadImageUrls(rows),
                this.loadRecorderNames(rows.map((row) => row.user_id)),
            ]);

            const items: ExperienceListItem[] = rows.map((row) => ({
                experience_id: row.experience_id,
                category_id: row.category_id,
                category_name: categoryMap.get(row.category_id) ?? null,
                description: row.description,
                image_id: row.image_id,
                image_url: imageUrlMap.get(row.experience_id) ?? '',
                recorder: recorderMap.get(row.user_id) ?? null,
                create_time: row.create_time,
            }));

            return { result: 0, msg: 'success', datas: { total, items } };
        } catch (error) {
            this.logger.error('查询经验记录列表失败:', error);
            return { result: 1, msg: '查询失败' };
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
     * 批量解析记录图片的预览URL
     * 收集全部图片 relation_id,一次查询文件表后按记录生成;
     * 文件缺失或记录无图时对应 URL 为空串
     *
     * @param records 记录原始行列表
     * @returns experience_id → 预览URL 映射
     */
    private async loadImageUrls(
        records: { experience_id: string; image_id: string | null }[]
    ): Promise<Map<string, string>> {
        const map = new Map<string, string>();
        const relationIds = [
            ...new Set(records.map((record) => record.image_id).filter((id): id is string => !!id)),
        ];
        if (relationIds.length === 0) {
            return map;
        }

        const files = await AppDataSource.getRepository(MinioFile).find({
            where: { relation_id: In(relationIds) },
            select: ['relation_id', 'object_name'],
        });
        const objectNameMap = new Map(files.map((file) => [file.relation_id, file.object_name]));

        for (const record of records) {
            map.set(
                record.experience_id,
                generateFileUrl(objectNameMap.get(record.image_id ?? '') ?? '')
            );
        }
        return map;
    }

    /**
     * 批量查询记录人姓名(自动去空)
     *
     * @param userIds 用户ID列表(可含 null/undefined)
     * @returns user_id → 姓名 映射
     */
    private async loadRecorderNames(
        userIds: (string | null | undefined)[]
    ): Promise<Map<string, string>> {
        const ids = [...new Set(userIds.filter((id): id is string => !!id))];
        const map = new Map<string, string>();
        if (ids.length === 0) {
            return map;
        }
        const users = await AppDataSource.getRepository(User).find({
            where: { user_id: In(ids) },
            select: ['user_id', 'name'],
        });
        for (const user of users) {
            map.set(user.user_id, user.name);
        }
        return map;
    }
}
