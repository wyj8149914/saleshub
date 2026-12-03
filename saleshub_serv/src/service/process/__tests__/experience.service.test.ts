import { generateFileUrl } from '../../../config/minio.config';
import {
    CreateExperienceDto,
    ExperienceIdDto,
    ListExperienceDto,
    UpdateExperienceDto,
} from '../../../dto/experience.dto';
import { ExperienceService } from '../experience.service';

// ==================== Mock 基础设施 ====================

/** 审计日志 mock,避免测试触发真实日志写入(工厂内惰性转发,规避变量提升 TDZ) */
const mockRecordOperation = jest.fn().mockResolvedValue(undefined);

jest.mock('../../log', () => ({
    recordOperation: (...args: unknown[]) => mockRecordOperation(...args),
}));

/** 链式 QueryBuilder mock:select/where 等返回自身,聚合方法按用例配置 */
const mockQueryBuilder = {
    select: jest.fn(),
    where: jest.fn(),
    andWhere: jest.fn(),
    orderBy: jest.fn(),
    limit: jest.fn(),
    offset: jest.fn(),
    getCount: jest.fn(),
    getRawMany: jest.fn(),
    getRawOne: jest.fn(),
};

/** 各实体仓储 mock,按实体类名路由(类属性初始化时通过 AppDataSource.getRepository 获取) */
const mockRepos = new Map<string, Record<string, jest.Mock>>();

function getMockRepo(entityName: string): Record<string, jest.Mock> {
    if (!mockRepos.has(entityName)) {
        mockRepos.set(entityName, {
            findOne: jest.fn(),
            find: jest.fn(),
            update: jest.fn(),
            save: jest.fn(),
            create: jest.fn((data: unknown) => data),
            createQueryBuilder: jest.fn(() => mockQueryBuilder),
        });
    }
    return mockRepos.get(entityName)!;
}

// 服务模块加载时即通过 AppDataSource.getRepository 获取仓储,须在导入前完成 mock
jest.mock('../../../config/database.config', () => ({
    AppDataSource: {
        getRepository: (entity: { name: string }) => getMockRepo(entity.name),
    },
}));

/** 被测服务实例 */
const experienceService = new ExperienceService();

/** 取某实体仓储 mock */
function repo(entityName: string): Record<string, jest.Mock> {
    return getMockRepo(entityName);
}

/** 链式方法默认返回自身,聚合方法给出默认空结果 */
beforeEach(() => {
    jest.clearAllMocks();
    for (const chainMethod of [
        mockQueryBuilder.select,
        mockQueryBuilder.where,
        mockQueryBuilder.andWhere,
        mockQueryBuilder.orderBy,
        mockQueryBuilder.limit,
        mockQueryBuilder.offset,
    ]) {
        (chainMethod as jest.Mock).mockReturnValue(mockQueryBuilder);
    }
    mockQueryBuilder.getCount.mockResolvedValue(0);
    mockQueryBuilder.getRawMany.mockResolvedValue([]);
    mockQueryBuilder.getRawOne.mockResolvedValue(null);
    // 仓储方法默认值:findOne 查不到、find 返回空,避免用例遗漏 mock 时崩溃
    for (const r of mockRepos.values()) {
        r.findOne.mockResolvedValue(null);
        r.find.mockResolvedValue([]);
    }
});

// ==================== 新建经验记录 ====================

describe('ExperienceService.create', () => {
    const dto: CreateExperienceDto = {
        user_id: 'u1',
        category_id: 'cat1',
        description: '装配前须确认扭矩',
        image_id: 'img1',
    };

    test('分类不存在或已停用返回错误', async () => {
        repo('ProcessCategory').findOne.mockResolvedValue(null);

        const result = await experienceService.create(dto);

        expect(result.result).toBe(1);
        expect(result.msg).toBe('经验分类不存在或已停用');
        expect(repo('ExperienceRecord').save).not.toHaveBeenCalled();
    });

    test('所选分类是流程分类时拒绝(只能挂经验分类)', async () => {
        repo('ProcessCategory').findOne.mockResolvedValue({
            category_id: 'cat1',
            category_type: 1,
        });

        const result = await experienceService.create(dto);

        expect(result.result).toBe(1);
        expect(result.msg).toBe('所选分类不是经验分类,请选择经验分类');
    });

    test('创建成功写入记录人与单张图片', async () => {
        repo('ProcessCategory').findOne.mockResolvedValue({
            category_id: 'cat1',
            category_type: 2,
        });

        const result = await experienceService.create(dto);

        expect(result.result).toBe(0);
        expect(result.datas?.experience_id).toBeDefined();
        expect(repo('ExperienceRecord').save).toHaveBeenCalledWith(
            expect.objectContaining({
                category_id: 'cat1',
                description: '装配前须确认扭矩',
                image_id: 'img1',
                user_id: 'u1',
                status: 1,
            })
        );
    });

    test('未传图片时 image_id 为空', async () => {
        repo('ProcessCategory').findOne.mockResolvedValue({
            category_id: 'cat1',
            category_type: 2,
        });

        const result = await experienceService.create({ ...dto, image_id: undefined });

        expect(result.result).toBe(0);
        expect(repo('ExperienceRecord').save).toHaveBeenCalledWith(
            expect.objectContaining({ image_id: null })
        );
    });
});

// ==================== 修改经验记录 ====================

describe('ExperienceService.update', () => {
    const baseDto: UpdateExperienceDto = {
        user_id: 'u2',
        experience_id: 'e1',
    };

    test('记录不存在或已停用返回错误', async () => {
        repo('ExperienceRecord').findOne.mockResolvedValue(null);

        const result = await experienceService.update({ ...baseDto, description: '新描述' });

        expect(result.result).toBe(1);
        expect(result.msg).toBe('经验记录不存在或已停用');
    });

    test('更换分类为不存在分类时返回错误', async () => {
        repo('ExperienceRecord').findOne.mockResolvedValue({
            experience_id: 'e1',
            description: '旧描述',
        });
        repo('ProcessCategory').findOne.mockResolvedValue(null);

        const result = await experienceService.update({ ...baseDto, category_id: 'cat9' });

        expect(result.result).toBe(1);
        expect(result.msg).toBe('经验分类不存在或已停用');
    });

    test('更换为流程分类时拒绝', async () => {
        repo('ExperienceRecord').findOne.mockResolvedValue({
            experience_id: 'e1',
            description: '旧描述',
        });
        repo('ProcessCategory').findOne.mockResolvedValue({
            category_id: 'cat9',
            category_type: 1,
        });

        const result = await experienceService.update({ ...baseDto, category_id: 'cat9' });

        expect(result.result).toBe(1);
        expect(result.msg).toBe('所选分类不是经验分类,请选择经验分类');
    });

    test('修改成功仅更新传入字段,image_id 空串表示清空', async () => {
        repo('ExperienceRecord').findOne.mockResolvedValue({
            experience_id: 'e1',
            description: '旧描述',
        });
        repo('ProcessCategory').findOne.mockResolvedValue({
            category_id: 'cat2',
            category_type: 2,
        });

        const result = await experienceService.update({
            ...baseDto,
            category_id: 'cat2',
            description: '新描述',
            image_id: '',
        });

        expect(result.result).toBe(0);
        const updateData = repo('ExperienceRecord').update.mock.calls[0][1];
        expect(updateData).toEqual(
            expect.objectContaining({
                category_id: 'cat2',
                description: '新描述',
                image_id: null,
            })
        );
    });

    test('未传字段不覆盖原值', async () => {
        repo('ExperienceRecord').findOne.mockResolvedValue({
            experience_id: 'e1',
            description: '旧描述',
        });

        const result = await experienceService.update({ ...baseDto });

        expect(result.result).toBe(0);
        const updateData = repo('ExperienceRecord').update.mock.calls[0][1];
        expect(updateData.category_id).toBeUndefined();
        expect(updateData.description).toBeUndefined();
        expect(updateData.image_id).toBeUndefined();
    });
});

// ==================== 删除经验记录 ====================

describe('ExperienceService.delete', () => {
    const dto: ExperienceIdDto = { user_id: 'u2', experience_id: 'e1' };

    test('记录不存在或已停用返回错误', async () => {
        repo('ExperienceRecord').findOne.mockResolvedValue(null);

        const result = await experienceService.delete(dto);

        expect(result.result).toBe(1);
        expect(result.msg).toBe('经验记录不存在或已停用');
    });

    test('删除成功置为停用状态(软删除)', async () => {
        repo('ExperienceRecord').findOne.mockResolvedValue({
            experience_id: 'e1',
            description: '旧描述',
        });

        const result = await experienceService.delete(dto);

        expect(result.result).toBe(0);
        expect(repo('ExperienceRecord').update).toHaveBeenCalledWith(
            { experience_id: 'e1' },
            expect.objectContaining({ status: 2 })
        );
    });
});

// ==================== 查询经验记录列表 ====================

describe('ExperienceService.list', () => {
    /** 标准 dto */
    const dto: ListExperienceDto = { pageIndex: 1, pageSize: 10 };

    /** 单条原始记录行(list 查询返回的原始数据) */
    const rawRow = {
        experience_id: 'e1',
        category_id: 'cat1',
        description: '装配前须确认扭矩',
        image_id: 'img1',
        user_id: 'u1',
        create_time: '2026-12-03 10:00:00',
    };

    /** 配好一条完整数据的链路(QueryBuilder/分类/文件/用户) */
    function mockOneRow() {
        mockQueryBuilder.getCount.mockResolvedValue(1);
        mockQueryBuilder.getRawMany.mockResolvedValue([rawRow]);
        repo('ProcessCategory').find.mockResolvedValue([
            { category_id: 'cat1', category_name: '装配' },
        ]);
        repo('MinioFile').find.mockResolvedValue([
            { relation_id: 'img1', object_name: '202612/a.png' },
        ]);
        repo('User').find.mockResolvedValue([{ user_id: 'u1', name: '张三' }]);
    }

    test('返回分页数据并解析分类名/图片URL/记录人', async () => {
        mockOneRow();

        const result = await experienceService.list(dto);

        expect(result.result).toBe(0);
        expect(result.datas?.total).toBe(1);
        expect(result.datas?.items).toEqual([
            {
                experience_id: 'e1',
                category_id: 'cat1',
                category_name: '装配',
                description: '装配前须确认扭矩',
                image_id: 'img1',
                image_url: generateFileUrl('202612/a.png'),
                recorder: '张三',
                create_time: '2026-12-03 10:00:00',
            },
        ]);
    });

    test('默认只查正常状态', async () => {
        await experienceService.list(dto);

        expect(mockQueryBuilder.where).toHaveBeenCalledWith('experience.status = :status', {
            status: 1,
        });
    });

    test('关键字按描述模糊匹配', async () => {
        await experienceService.list({ ...dto, keyword: '扭矩' });

        expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
            'experience.description LIKE :keyword',
            { keyword: '%扭矩%' }
        );
    });

    test('分类过滤条件生效', async () => {
        await experienceService.list({ ...dto, category_id: 'cat1' });

        expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
            'experience.category_id = :categoryId',
            { categoryId: 'cat1' }
        );
    });

    test('无图时图片URL为空串,记录人缺失时为null', async () => {
        mockQueryBuilder.getCount.mockResolvedValue(1);
        mockQueryBuilder.getRawMany.mockResolvedValue([{ ...rawRow, image_id: null }]);
        repo('ProcessCategory').find.mockResolvedValue([
            { category_id: 'cat1', category_name: '装配' },
        ]);
        repo('MinioFile').find.mockResolvedValue([]);
        repo('User').find.mockResolvedValue([]);

        const result = await experienceService.list(dto);

        expect(result.datas?.items[0].image_url).toBe('');
        expect(result.datas?.items[0].recorder).toBeNull();
    });
});
