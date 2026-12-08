import { generateFileUrl } from '../../../config/minio.config';
import {
    CreateProcessDto,
    CreateProcessNodeDto,
    ListProcessDto,
    MoveProcessNodeDto,
    ProcessDetailDto,
    ProcessIdDto,
    ProcessNodeIdDto,
    UpdateProcessDto,
    UpdateProcessNodeDto,
} from '../../../dto/process.dto';
import {
    CATEGORY_TYPE_EXPERIENCE,
    CreateProcessCategoryDto,
    ListProcessCategoryDto,
    ProcessCategoryIdDto,
    UpdateProcessCategoryDto,
} from '../../../dto/processCategory.dto';
import { ProcessCategoryService } from '../category.service';
import { ProcessService } from '../process.service';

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
const categoryService = new ProcessCategoryService();
const processService = new ProcessService();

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

// ==================== 流程分类 ====================

describe('ProcessCategoryService.create', () => {
    const dto: CreateProcessCategoryDto = {
        user_id: 'admin1',
        category_name: '研发',
    };

    test('非管理员创建分类被拒绝', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'user' });

        const result = await categoryService.create(dto);

        expect(result.result).toBe(1);
        expect(result.msg).toContain('无权限');
        // 未写入任何数据
        expect(repo('ProcessCategory').save).not.toHaveBeenCalled();
    });

    test('正常状态下重名返回错误', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessCategory').findOne.mockResolvedValue({ category_id: 'existing' });

        const result = await categoryService.create(dto);

        expect(result.result).toBe(1);
        expect(result.msg).toBe('分类名称已存在');
    });

    test('重名校验只在正常状态范围内(已停用同名分类不阻止)', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessCategory').findOne.mockResolvedValue(null);

        const result = await categoryService.create(dto);

        expect(result.result).toBe(0);
        // 重名查询条件包含 status=1
        expect(repo('ProcessCategory').findOne).toHaveBeenCalledWith(
            expect.objectContaining({
                where: expect.objectContaining({ status: 1 }),
            })
        );
    });

    test('创建成功返回分类ID', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessCategory').findOne.mockResolvedValue(null);

        const result = await categoryService.create(dto);

        expect(result.result).toBe(0);
        expect(result.datas?.category_id).toBeDefined();
        expect(repo('ProcessCategory').save).toHaveBeenCalledWith(
            expect.objectContaining({
                category_name: '研发',
                status: 1,
                user_id: 'admin1',
            })
        );
    });
});

describe('ProcessCategoryService.update', () => {
    const dto: UpdateProcessCategoryDto = {
        user_id: 'admin1',
        category_id: 'c1',
        category_name: '生产',
    };

    test('非管理员修改分类被拒绝', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'user' });

        const result = await categoryService.update(dto);

        expect(result.result).toBe(1);
        expect(result.msg).toContain('无权限');
    });

    test('分类不存在或已停用返回错误', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessCategory').findOne.mockResolvedValue(null);

        const result = await categoryService.update(dto);

        expect(result.result).toBe(1);
        expect(result.msg).toBe('流程分类不存在或已停用');
    });

    test('改名撞上其他正常分类返回错误', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessCategory')
            .findOne.mockResolvedValueOnce({ category_id: 'c1', category_name: '研发' }) // 自身存在
            .mockResolvedValueOnce({ category_id: 'c2', category_name: '生产' }); // 重名分类

        const result = await categoryService.update(dto);

        expect(result.result).toBe(1);
        expect(result.msg).toBe('分类名称已存在');
    });

    test('修改成功更新名称', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessCategory')
            .findOne.mockResolvedValueOnce({ category_id: 'c1', category_name: '研发' })
            .mockResolvedValueOnce(null);

        const result = await categoryService.update(dto);

        expect(result.result).toBe(0);
        expect(repo('ProcessCategory').update).toHaveBeenCalledWith(
            { category_id: 'c1' },
            expect.objectContaining({ category_name: '生产' })
        );
    });
});

describe('ProcessCategoryService.delete', () => {
    const dto: ProcessCategoryIdDto = {
        user_id: 'admin1',
        category_id: 'c1',
    };

    test('非管理员删除分类被拒绝', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'user' });

        const result = await categoryService.delete(dto);

        expect(result.result).toBe(1);
        expect(result.msg).toContain('无权限');
    });

    test('分类不存在返回错误', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessCategory').findOne.mockResolvedValue(null);

        const result = await categoryService.delete(dto);

        expect(result.result).toBe(1);
        expect(result.msg).toBe('流程分类不存在或已停用');
    });

    test('分类下存在正常流程时阻止停用', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessCategory').findOne.mockResolvedValue({ category_id: 'c1' });
        repo('Process').findOne.mockResolvedValue({ process_id: 'p1' });

        const result = await categoryService.delete(dto);

        expect(result.result).toBe(1);
        expect(result.msg).toBe('该分类下存在正常状态的流程,无法停用');
        expect(repo('ProcessCategory').update).not.toHaveBeenCalled();
    });

    test('删除成功置为停用状态', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessCategory').findOne.mockResolvedValue({ category_id: 'c1' });
        repo('Process').findOne.mockResolvedValue(null);

        const result = await categoryService.delete(dto);

        expect(result.result).toBe(0);
        expect(repo('ProcessCategory').update).toHaveBeenCalledWith(
            { category_id: 'c1' },
            expect.objectContaining({ status: 2 })
        );
    });
});

describe('ProcessCategoryService.list', () => {
    test('默认只返回正常状态分类,按排序号升序排列', async () => {
        repo('ProcessCategory').find.mockResolvedValue([
            { category_id: 'c2', category_name: '生产', status: 1, create_time: new Date() },
        ]);

        const dto: ListProcessCategoryDto = {};
        const result = await categoryService.list(dto);

        expect(result.result).toBe(0);
        expect(repo('ProcessCategory').find).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { status: 1 },
                order: { sort: 'ASC', create_time: 'DESC' },
            })
        );
        expect(result.datas?.items).toHaveLength(1);
    });

    test('管理员传 include_stopped 时返回含停用的全部分类', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessCategory').find.mockResolvedValue([
            { category_id: 'c1', category_name: '研发', status: 2, create_time: new Date() },
        ]);

        const dto: ListProcessCategoryDto = { user_id: 'admin1', include_stopped: 1 };
        const result = await categoryService.list(dto);

        expect(result.result).toBe(0);
        expect(repo('ProcessCategory').find).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {},
            })
        );
        expect(result.datas?.items).toHaveLength(1);
    });

    test('非管理员传 include_stopped 仍只返回正常状态', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'user' });
        repo('ProcessCategory').find.mockResolvedValue([]);

        const dto: ListProcessCategoryDto = { user_id: 'user1', include_stopped: 1 };
        await categoryService.list(dto);

        expect(repo('ProcessCategory').find).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { status: 1 },
            })
        );
    });
});

describe('ProcessCategoryService.restore', () => {
    const dto: ProcessCategoryIdDto = {
        user_id: 'admin1',
        category_id: 'c1',
    };

    test('非管理员恢复分类被拒绝', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'user' });

        const result = await categoryService.restore(dto);

        expect(result.result).toBe(1);
        expect(result.msg).toContain('无权限');
        expect(repo('ProcessCategory').update).not.toHaveBeenCalled();
    });

    test('分类不存在返回错误', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessCategory').findOne.mockResolvedValue(null);

        const result = await categoryService.restore(dto);

        expect(result.result).toBe(1);
        expect(result.msg).toBe('流程分类不存在');
    });

    test('恢复已停用分类成功(status置回1)', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessCategory').findOne.mockResolvedValue({ category_id: 'c1', status: 2 });

        const result = await categoryService.restore(dto);

        expect(result.result).toBe(0);
        expect(repo('ProcessCategory').update).toHaveBeenCalledWith(
            { category_id: 'c1' },
            expect.objectContaining({ status: 1 })
        );
    });

    test('已是正常状态时幂等成功,不重复更新', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessCategory').findOne.mockResolvedValue({ category_id: 'c1', status: 1 });

        const result = await categoryService.restore(dto);

        expect(result.result).toBe(0);
        expect(repo('ProcessCategory').update).not.toHaveBeenCalled();
    });
});

// ==================== 流程 ====================

describe('ProcessService.create', () => {
    const dto: CreateProcessDto = {
        user_id: 'admin1',
        process_name: '新产品研发流程',
        category_id: 'c1',
    };

    test('非管理员创建流程被拒绝', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'user' });

        const result = await processService.create(dto);

        expect(result.result).toBe(1);
        expect(result.msg).toContain('无权限');
    });

    test('分类不存在或已停用返回错误', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessCategory').findOne.mockResolvedValue(null);

        const result = await processService.create(dto);

        expect(result.result).toBe(1);
        expect(result.msg).toBe('流程分类不存在或已停用');
    });

    test('创建成功返回流程ID', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessCategory').findOne.mockResolvedValue({
            category_id: 'c1',
            category_name: '研发',
        });

        const result = await processService.create(dto);

        expect(result.result).toBe(0);
        expect(result.datas?.process_id).toBeDefined();
        expect(repo('Process').save).toHaveBeenCalledWith(
            expect.objectContaining({
                process_name: '新产品研发流程',
                category_id: 'c1',
                status: 1,
            })
        );
    });
});

describe('ProcessService.update', () => {
    const dto: UpdateProcessDto = {
        user_id: 'admin1',
        process_id: 'p1',
        process_name: '更名后的流程',
    };

    test('非管理员修改流程被拒绝', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'user' });

        const result = await processService.update(dto);

        expect(result.result).toBe(1);
        expect(result.msg).toContain('无权限');
    });

    test('流程不存在或已停用返回错误', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('Process').findOne.mockResolvedValue(null);

        const result = await processService.update(dto);

        expect(result.result).toBe(1);
        expect(result.msg).toBe('流程不存在或已停用');
    });

    test('更换分类时校验目标分类存在', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('Process').findOne.mockResolvedValue({ process_id: 'p1', category_id: 'c1' });
        repo('ProcessCategory').findOne.mockResolvedValue(null);

        const result = await processService.update({ ...dto, category_id: 'c404' });

        expect(result.result).toBe(1);
        expect(result.msg).toBe('流程分类不存在或已停用');
    });

    test('修改成功仅更新传入字段', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('Process').findOne.mockResolvedValue({
            process_id: 'p1',
            process_name: '旧名称',
            category_id: 'c1',
        });

        const result = await processService.update(dto);

        expect(result.result).toBe(0);
        expect(repo('Process').update).toHaveBeenCalledWith(
            { process_id: 'p1' },
            expect.objectContaining({ process_name: '更名后的流程' })
        );
        // 未传 category_id,不应包含在更新里
        const updateArg = repo('Process').update.mock.calls[0][1] as Record<string, unknown>;
        expect(updateArg.category_id).toBeUndefined();
    });
});

describe('ProcessService.delete', () => {
    const dto: ProcessIdDto = { user_id: 'admin1', process_id: 'p1' };

    test('非管理员删除流程被拒绝', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'user' });

        const result = await processService.delete(dto);

        expect(result.result).toBe(1);
        expect(result.msg).toContain('无权限');
    });

    test('删除成功置为停用状态', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('Process').findOne.mockResolvedValue({ process_id: 'p1', process_name: '流程A' });

        const result = await processService.delete(dto);

        expect(result.result).toBe(0);
        expect(repo('Process').update).toHaveBeenCalledWith(
            { process_id: 'p1' },
            expect.objectContaining({ status: 2 })
        );
    });
});

describe('ProcessService.restore', () => {
    const dto: ProcessIdDto = { user_id: 'admin1', process_id: 'p1' };

    test('非管理员恢复流程被拒绝', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'user' });

        const result = await processService.restore(dto);

        expect(result.result).toBe(1);
        expect(result.msg).toContain('无权限');
        expect(repo('Process').update).not.toHaveBeenCalled();
    });

    test('流程不存在返回错误', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('Process').findOne.mockResolvedValue(null);

        const result = await processService.restore(dto);

        expect(result.result).toBe(1);
        expect(result.msg).toBe('流程不存在');
    });

    test('恢复已停用流程成功(status置回1)', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('Process').findOne.mockResolvedValue({
            process_id: 'p1',
            process_name: '流程A',
            status: 2,
        });

        const result = await processService.restore(dto);

        expect(result.result).toBe(0);
        expect(repo('Process').update).toHaveBeenCalledWith(
            { process_id: 'p1' },
            expect.objectContaining({ status: 1 })
        );
    });

    test('已是正常状态时幂等成功,不重复更新', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('Process').findOne.mockResolvedValue({
            process_id: 'p1',
            process_name: '流程A',
            status: 1,
        });

        const result = await processService.restore(dto);

        expect(result.result).toBe(0);
        expect(repo('Process').update).not.toHaveBeenCalled();
    });
});

describe('ProcessService.list', () => {
    test('只查正常状态,按创建时间倒序分页', async () => {
        mockQueryBuilder.getCount.mockResolvedValue(1);
        mockQueryBuilder.getRawMany.mockResolvedValue([
            {
                process_id: 'p1',
                process_name: '流程A',
                category_id: 'c1',
                status: 1,
                create_time: '2026-01-01 00:00:00',
            },
        ]);

        const dto: ListProcessDto = { pageIndex: 1, pageSize: 10 };
        const result = await processService.list(dto);

        expect(result.result).toBe(0);
        expect(mockQueryBuilder.where).toHaveBeenCalledWith('process.status = :status', {
            status: 1,
        });
        expect(mockQueryBuilder.orderBy).toHaveBeenCalledWith('process.create_time', 'DESC');
        expect(mockQueryBuilder.limit).toHaveBeenCalledWith(10);
        expect(mockQueryBuilder.offset).toHaveBeenCalledWith(0);
        expect(result.datas?.total).toBe(1);
        expect(result.datas?.items).toHaveLength(1);
    });

    test('keyword 对流程名称模糊匹配', async () => {
        const dto: ListProcessDto = { pageIndex: 1, pageSize: 10, keyword: '研发' };
        await processService.list(dto);

        expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
            'process.process_name LIKE :keyword',
            {
                keyword: '%研发%',
            }
        );
    });

    test('category_id 过滤', async () => {
        const dto: ListProcessDto = { pageIndex: 1, pageSize: 10, category_id: 'c1' };
        await processService.list(dto);

        expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
            'process.category_id = :categoryId',
            {
                categoryId: 'c1',
            }
        );
    });

    test('非管理员传 include_stopped 仍只查正常状态', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'user' });

        const dto: ListProcessDto = {
            pageIndex: 1,
            pageSize: 10,
            user_id: 'user1',
            include_stopped: 1,
        };
        await processService.list(dto);

        expect(mockQueryBuilder.where).toHaveBeenCalledWith('process.status = :status', {
            status: 1,
        });
    });

    test('管理员传 include_stopped 查询含停用流程', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        mockQueryBuilder.getCount.mockResolvedValue(1);
        mockQueryBuilder.getRawMany.mockResolvedValue([
            {
                process_id: 'p1',
                process_name: '流程A',
                category_id: 'c1',
                status: 2,
                create_time: '2026-01-01 00:00:00',
            },
        ]);

        const dto: ListProcessDto = {
            pageIndex: 1,
            pageSize: 10,
            user_id: 'admin1',
            include_stopped: 1,
        };
        const result = await processService.list(dto);

        // 查询正常执行且返回停用数据
        expect(result.result).toBe(0);
        expect(result.datas?.items[0]?.status).toBe(2);
        // 不追加 status 过滤
        expect(mockQueryBuilder.where).not.toHaveBeenCalledWith(
            'process.status = :status',
            expect.anything()
        );
    });
});

describe('ProcessService.detail', () => {
    test('流程不存在返回错误', async () => {
        repo('Process').findOne.mockResolvedValue(null);

        const dto: ProcessDetailDto = { process_id: 'p404' };
        const result = await processService.detail(dto);

        expect(result.result).toBe(1);
        expect(result.msg).toBe('流程不存在或已停用');
    });

    test('返回流程信息与节点列表(按 sort 升序,仅正常节点)', async () => {
        repo('Process').findOne.mockResolvedValue({
            process_id: 'p1',
            process_name: '流程A',
            category_id: 'c1',
            status: 1,
            create_time: new Date('2026-01-01T00:00:00'),
        });
        repo('ProcessCategory').findOne.mockResolvedValue({
            category_id: 'c1',
            category_name: '研发',
        });
        repo('ProcessNode').find.mockResolvedValue([
            {
                node_id: 'n1',
                node_name: '需求分析',
                description: '整理需求',
                image_id: 'img1',
                sort: 1,
            },
            { node_id: 'n2', node_name: '设计', description: null, image_id: null, sort: 2 },
        ]);
        repo('MinioFile').find.mockResolvedValue([
            { relation_id: 'img1', object_name: '202601/a.png' },
        ]);

        const dto: ProcessDetailDto = { process_id: 'p1' };
        const result = await processService.detail(dto);

        expect(result.result).toBe(0);
        // 节点查询按 sort 升序
        expect(repo('ProcessNode').find).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { process_id: 'p1', status: 1 },
                order: { sort: 'ASC' },
            })
        );
        expect(result.datas?.category_name).toBe('研发');
        expect(result.datas?.nodes).toEqual([
            {
                node_id: 'n1',
                node_name: '需求分析',
                description: '整理需求',
                image_id: 'img1',
                image_url: generateFileUrl('202601/a.png'),
                sort: 1,
            },
            {
                node_id: 'n2',
                node_name: '设计',
                description: null,
                image_id: null,
                image_url: '',
                sort: 2,
            },
        ]);
    });

    test('节点图片URL解析(文件缺失或无图时为空串)', async () => {
        repo('Process').findOne.mockResolvedValue({
            process_id: 'p1',
            process_name: '流程A',
            category_id: 'c1',
            status: 1,
            create_time: new Date('2026-01-01T00:00:00'),
        });
        repo('ProcessCategory').findOne.mockResolvedValue({
            category_id: 'c1',
            category_name: '研发',
        });
        // img404 在文件表中缺失,img2 正常
        repo('ProcessNode').find.mockResolvedValue([
            {
                node_id: 'n1',
                node_name: '需求分析',
                description: null,
                image_id: 'img404',
                sort: 1,
            },
            {
                node_id: 'n2',
                node_name: '设计',
                description: null,
                image_id: 'img2',
                sort: 2,
            },
        ]);
        repo('MinioFile').find.mockResolvedValue([
            { relation_id: 'img2', object_name: '202601/b.png' },
        ]);

        const result = await processService.detail({ process_id: 'p1' });

        expect(result.datas?.nodes[0]?.image_url).toBe('');
        expect(result.datas?.nodes[1]?.image_url).toContain('202601/b.png');
    });
});

// ==================== 流程节点 ====================

describe('ProcessService.createNode', () => {
    const dto: CreateProcessNodeDto = {
        user_id: 'admin1',
        process_id: 'p1',
        node_name: '需求分析',
    };

    test('非管理员添加节点被拒绝', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'user' });

        const result = await processService.createNode(dto);

        expect(result.result).toBe(1);
        expect(result.msg).toContain('无权限');
    });

    test('所属流程不存在或已停用返回错误', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('Process').findOne.mockResolvedValue(null);

        const result = await processService.createNode(dto);

        expect(result.result).toBe(1);
        expect(result.msg).toBe('流程不存在或已停用');
    });

    test('新节点追加到末尾(排序号=当前最大+1)', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('Process').findOne.mockResolvedValue({ process_id: 'p1' });
        repo('ProcessNode').findOne.mockResolvedValue({ node_id: 'n9', sort: 3 });

        const result = await processService.createNode(dto);

        expect(result.result).toBe(0);
        expect(repo('ProcessNode').save).toHaveBeenCalledWith(
            expect.objectContaining({
                process_id: 'p1',
                node_name: '需求分析',
                sort: 4,
            })
        );
    });

    test('流程暂无节点时排序号从1开始', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('Process').findOne.mockResolvedValue({ process_id: 'p1' });
        repo('ProcessNode').findOne.mockResolvedValue(null);

        const result = await processService.createNode(dto);

        expect(result.result).toBe(0);
        expect(repo('ProcessNode').save).toHaveBeenCalledWith(expect.objectContaining({ sort: 1 }));
    });

    test('创建节点携带单张参考图片image_id', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('Process').findOne.mockResolvedValue({ process_id: 'p1' });
        repo('ProcessNode').findOne.mockResolvedValue(null);

        const result = await processService.createNode({ ...dto, image_id: 'img1' });

        expect(result.result).toBe(0);
        expect(repo('ProcessNode').save).toHaveBeenCalledWith(
            expect.objectContaining({ image_id: 'img1' })
        );
    });

    test('创建节点不传图片时image_id为空', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('Process').findOne.mockResolvedValue({ process_id: 'p1' });
        repo('ProcessNode').findOne.mockResolvedValue(null);

        const result = await processService.createNode(dto);

        expect(result.result).toBe(0);
        expect(repo('ProcessNode').save).toHaveBeenCalledWith(
            expect.objectContaining({ image_id: null })
        );
    });
});

describe('ProcessService.updateNode', () => {
    const dto: UpdateProcessNodeDto = {
        user_id: 'admin1',
        node_id: 'n1',
        node_name: '需求评审',
    };

    test('非管理员修改节点被拒绝', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'user' });

        const result = await processService.updateNode(dto);

        expect(result.result).toBe(1);
        expect(result.msg).toContain('无权限');
    });

    test('节点不存在或已停用返回错误', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessNode').findOne.mockResolvedValue(null);

        const result = await processService.updateNode(dto);

        expect(result.result).toBe(1);
        expect(result.msg).toBe('流程节点不存在或已停用');
    });

    test('修改成功仅更新传入字段,可清空说明', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessNode').findOne.mockResolvedValue({
            node_id: 'n1',
            node_name: '需求分析',
            description: '旧说明',
            image_id: 'img1',
        });

        const result = await processService.updateNode({ ...dto, description: '' });

        expect(result.result).toBe(0);
        expect(repo('ProcessNode').update).toHaveBeenCalledWith(
            { node_id: 'n1' },
            expect.objectContaining({ node_name: '需求评审', description: '' })
        );
    });

    test('更换图片写入新image_id,传空串清空图片', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessNode').findOne.mockResolvedValue({
            node_id: 'n1',
            node_name: '需求分析',
            image_id: 'img1',
        });

        // 更换图片
        const changeResult = await processService.updateNode({ ...dto, image_id: 'img2' });
        expect(changeResult.result).toBe(0);
        expect(repo('ProcessNode').update).toHaveBeenLastCalledWith(
            { node_id: 'n1' },
            expect.objectContaining({ image_id: 'img2' })
        );

        // 传空串清空图片
        await processService.updateNode({ ...dto, image_id: '' });
        expect(repo('ProcessNode').update).toHaveBeenLastCalledWith(
            { node_id: 'n1' },
            expect.objectContaining({ image_id: null })
        );
    });
});

describe('ProcessService.deleteNode', () => {
    const dto: ProcessNodeIdDto = { user_id: 'admin1', node_id: 'n1' };

    test('非管理员删除节点被拒绝', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'user' });

        const result = await processService.deleteNode(dto);

        expect(result.result).toBe(1);
        expect(result.msg).toContain('无权限');
    });

    test('删除成功置为停用状态', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessNode').findOne.mockResolvedValue({ node_id: 'n1', node_name: '需求分析' });

        const result = await processService.deleteNode(dto);

        expect(result.result).toBe(0);
        expect(repo('ProcessNode').update).toHaveBeenCalledWith(
            { node_id: 'n1' },
            expect.objectContaining({ status: 2 })
        );
    });
});

describe('ProcessService.moveNode', () => {
    const makeDto = (direction: number): MoveProcessNodeDto => ({
        user_id: 'admin1',
        node_id: 'n2',
        direction,
    });

    /** 构造三节点流程:n1(sort1) → n2(sort2) → n3(sort3) */
    function mockThreeNodes(): void {
        repo('ProcessNode').findOne.mockResolvedValue({
            node_id: 'n2',
            process_id: 'p1',
            sort: 2,
        });
        repo('ProcessNode').find.mockResolvedValue([
            { node_id: 'n1', sort: 1 },
            { node_id: 'n2', sort: 2 },
            { node_id: 'n3', sort: 3 },
        ]);
    }

    test('非管理员移动节点被拒绝', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'user' });

        const result = await processService.moveNode(makeDto(1));

        expect(result.result).toBe(1);
        expect(result.msg).toContain('无权限');
    });

    test('上移与前一节点交换排序号', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        mockThreeNodes();

        const result = await processService.moveNode(makeDto(1));

        expect(result.result).toBe(0);
        const saves = repo('ProcessNode').update.mock.calls;
        expect(saves).toHaveLength(2);
    });

    test('已在最前时上移返回错误', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessNode').findOne.mockResolvedValue({
            node_id: 'n1',
            process_id: 'p1',
            sort: 1,
        });
        repo('ProcessNode').find.mockResolvedValue([
            { node_id: 'n1', sort: 1 },
            { node_id: 'n2', sort: 2 },
        ]);

        const result = await processService.moveNode(makeDto(1));

        expect(result.result).toBe(1);
        expect(result.msg).toBe('节点已在最前,无法上移');
    });

    test('已在最后时下移返回错误', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessNode').findOne.mockResolvedValue({
            node_id: 'n3',
            process_id: 'p1',
            sort: 3,
        });
        repo('ProcessNode').find.mockResolvedValue([
            { node_id: 'n1', sort: 1 },
            { node_id: 'n3', sort: 3 },
        ]);

        const result = await processService.moveNode(makeDto(2));

        expect(result.result).toBe(1);
        expect(result.msg).toBe('节点已在最后,无法下移');
    });
});

// ==================== 分类类型(category_type) ====================

describe('流程分类类型(category_type)', () => {
    test('新建分类默认为流程分类', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessCategory').findOne.mockResolvedValue(null);

        const result = await categoryService.create({
            user_id: 'admin1',
            category_name: '研发',
        });

        expect(result.result).toBe(0);
        expect(repo('ProcessCategory').save).toHaveBeenCalledWith(
            expect.objectContaining({ category_type: 1 })
        );
    });

    test('新建分类可指定为经验分类', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessCategory').findOne.mockResolvedValue(null);

        const result = await categoryService.create({
            user_id: 'admin1',
            category_name: '装配技巧',
            category_type: CATEGORY_TYPE_EXPERIENCE,
        });

        expect(result.result).toBe(0);
        expect(repo('ProcessCategory').save).toHaveBeenCalledWith(
            expect.objectContaining({ category_type: CATEGORY_TYPE_EXPERIENCE })
        );
    });

    test('重名校验限定在同类型范围内', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessCategory').findOne.mockResolvedValue(null);

        await categoryService.create({
            user_id: 'admin1',
            category_name: '生产',
            category_type: CATEGORY_TYPE_EXPERIENCE,
        });

        expect(repo('ProcessCategory').findOne).toHaveBeenCalledWith(
            expect.objectContaining({
                where: expect.objectContaining({
                    status: 1,
                    category_type: CATEGORY_TYPE_EXPERIENCE,
                }),
            })
        );
    });

    test('改名重名校验按自身类型', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessCategory')
            .findOne.mockResolvedValueOnce({
                category_id: 'c1',
                category_name: '研发',
                category_type: 2,
            })
            .mockResolvedValueOnce(null);

        const result = await categoryService.update({
            user_id: 'admin1',
            category_id: 'c1',
            category_name: '生产',
        });

        expect(result.result).toBe(0);
        const dupWhere = repo('ProcessCategory').findOne.mock.calls[1][0].where;
        expect(dupWhere.category_type).toBe(2);
    });

    test('停用经验分类时分类下存在正常经验记录则阻止', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessCategory').findOne.mockResolvedValue({
            category_id: 'c2',
            category_name: '装配技巧',
            category_type: CATEGORY_TYPE_EXPERIENCE,
        });
        repo('ExperienceRecord').findOne.mockResolvedValue({ experience_id: 'e1' });

        const result = await categoryService.delete({ user_id: 'admin1', category_id: 'c2' });

        expect(result.result).toBe(1);
        expect(result.msg).toBe('该分类下存在正常状态的经验记录,无法停用');
    });

    test('停用经验分类只检查经验记录不检查流程', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessCategory').findOne.mockResolvedValue({
            category_id: 'c2',
            category_name: '装配技巧',
            category_type: CATEGORY_TYPE_EXPERIENCE,
        });
        repo('ExperienceRecord').findOne.mockResolvedValue(null);
        repo('Process').findOne.mockResolvedValue({ process_id: 'p1' });

        const result = await categoryService.delete({ user_id: 'admin1', category_id: 'c2' });

        expect(result.result).toBe(0);
        expect(repo('Process').findOne).not.toHaveBeenCalled();
    });

    test('分类列表可按类型过滤', async () => {
        repo('ProcessCategory').find.mockResolvedValue([
            {
                category_id: 'c2',
                category_name: '装配技巧',
                category_type: 2,
                status: 1,
                create_time: new Date(),
            },
        ]);

        const result = await categoryService.list({ category_type: CATEGORY_TYPE_EXPERIENCE });

        expect(result.result).toBe(0);
        expect(repo('ProcessCategory').find).toHaveBeenCalledWith(
            expect.objectContaining({
                where: expect.objectContaining({ category_type: CATEGORY_TYPE_EXPERIENCE }),
            })
        );
    });

    test('分类列表条目包含类型字段', async () => {
        repo('ProcessCategory').find.mockResolvedValue([
            {
                category_id: 'c1',
                category_name: '研发',
                category_type: 1,
                status: 1,
                create_time: new Date(),
            },
        ]);

        const result = await categoryService.list({});

        expect(result.result).toBe(0);
        expect(result.datas?.items[0].category_type).toBe(1);
    });
});

// ==================== 分类排序值(sort) ====================

describe('流程分类排序值(sort)', () => {
    test('新分类排序号追加到同类型正常分类末尾', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessCategory')
            .findOne.mockResolvedValueOnce(null) // 重名校验通过
            .mockResolvedValueOnce({ category_id: 'c9', sort: 3 }); // 同类型末尾分类

        const result = await categoryService.create({
            user_id: 'admin1',
            category_name: '质量',
            category_type: CATEGORY_TYPE_EXPERIENCE,
        });

        expect(result.result).toBe(0);
        const saved = repo('ProcessCategory').save.mock.calls[0][0];
        expect(saved.sort).toBe(4);
    });

    test('排序号查询限定在同类型正常分类内', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessCategory').findOne.mockResolvedValueOnce(null).mockResolvedValueOnce(null);

        await categoryService.create({ user_id: 'admin1', category_name: '研发' });

        // 第二次 findOne 是排序号查询:条件含类型与正常状态,按排序号倒序取末尾
        const lastCall = repo('ProcessCategory').findOne.mock.calls[1][0];
        expect(lastCall.where).toEqual(expect.objectContaining({ status: 1, category_type: 1 }));
        expect(lastCall.order).toEqual({ sort: 'DESC' });
    });
});

// ==================== 分类移动(move) ====================

describe('ProcessCategoryService.move', () => {
    /** 构造移动 dto */
    const makeDto = (direction: number) => ({
        user_id: 'admin1',
        category_id: 'c2',
        direction,
    });

    test('非管理员移动分类被拒绝', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'user' });

        const result = await categoryService.move(makeDto(1));

        expect(result.result).toBe(1);
        expect(result.msg).toContain('无权限');
        expect(repo('ProcessCategory').update).not.toHaveBeenCalled();
    });

    test('分类不存在或已停用返回错误', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessCategory').findOne.mockResolvedValue(null);

        const result = await categoryService.move(makeDto(1));

        expect(result.result).toBe(1);
        expect(result.msg).toBe('流程分类不存在或已停用');
    });

    test('上移与前一同类型正常分类交换排序号', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessCategory').findOne.mockResolvedValue({
            category_id: 'c2',
            category_name: '生产',
            sort: 2,
            category_type: 1,
        });
        repo('ProcessCategory').find.mockResolvedValue([
            { category_id: 'c1', sort: 1 },
            { category_id: 'c2', sort: 2 },
            { category_id: 'c3', sort: 3 },
        ]);

        const result = await categoryService.move(makeDto(1));

        expect(result.result).toBe(0);
        // 移动查询限定在同类型正常分类内
        expect(repo('ProcessCategory').find).toHaveBeenCalledWith(
            expect.objectContaining({
                where: expect.objectContaining({ status: 1, category_type: 1 }),
            })
        );
        const updates = repo('ProcessCategory').update.mock.calls;
        expect(updates).toHaveLength(2);
        expect(updates[0]).toEqual([{ category_id: 'c2' }, expect.objectContaining({ sort: 1 })]);
        expect(updates[1]).toEqual([{ category_id: 'c1' }, expect.objectContaining({ sort: 2 })]);
    });

    test('已在最前时上移返回错误', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessCategory').findOne.mockResolvedValue({
            category_id: 'c1',
            category_name: '研发',
            sort: 1,
            category_type: 1,
        });
        repo('ProcessCategory').find.mockResolvedValue([
            { category_id: 'c1', sort: 1 },
            { category_id: 'c2', sort: 2 },
        ]);

        const result = await categoryService.move(makeDto(1));

        expect(result.result).toBe(1);
        expect(result.msg).toBe('分类已在最前,无法上移');
    });

    test('已在最后时下移返回错误', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });
        repo('ProcessCategory').findOne.mockResolvedValue({
            category_id: 'c3',
            category_name: '质量',
            sort: 3,
            category_type: 1,
        });
        repo('ProcessCategory').find.mockResolvedValue([
            { category_id: 'c1', sort: 1 },
            { category_id: 'c3', sort: 3 },
        ]);

        const result = await categoryService.move(makeDto(2));

        expect(result.result).toBe(1);
        expect(result.msg).toBe('分类已在最后,无法下移');
    });
});
