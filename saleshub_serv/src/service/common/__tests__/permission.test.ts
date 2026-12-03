import { checkAdmin, resolveIncludeStopped } from '../permission';

// ==================== Mock 基础设施 ====================

/** 各实体仓储 mock,按实体类名路由(与各服务测试同一套路由方式) */
const mockRepos = new Map<string, Record<string, jest.Mock>>();

function getMockRepo(entityName: string): Record<string, jest.Mock> {
    if (!mockRepos.has(entityName)) {
        mockRepos.set(entityName, {
            findOne: jest.fn(),
            find: jest.fn(),
            update: jest.fn(),
            save: jest.fn(),
        });
    }
    return mockRepos.get(entityName)!;
}

// 权限模块加载时通过 AppDataSource.getRepository 获取仓储,须在导入前完成 mock
jest.mock('../../../config/database.config', () => ({
    AppDataSource: {
        getRepository: (entity: { name: string }) => getMockRepo(entity.name),
    },
}));

/** 取某实体仓储 mock */
function repo(entityName: string): Record<string, jest.Mock> {
    return getMockRepo(entityName);
}

beforeEach(() => {
    jest.clearAllMocks();
    repo('User').findOne.mockResolvedValue(null);
});

// ==================== checkAdmin ====================

describe('checkAdmin', () => {
    test('用户不存在返回「用户不存在」', async () => {
        repo('User').findOne.mockResolvedValue(null);

        const result = await checkAdmin('u-none');

        expect(result).toBe('用户不存在');
        expect(repo('User').findOne).toHaveBeenCalledWith({
            where: { user_id: 'u-none' },
            select: ['role'],
        });
    });

    test('普通用户返回传入的拒绝文案', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'user' });

        const result = await checkAdmin('u1', '无权限操作,仅管理员可维护流程资料');

        expect(result).toBe('无权限操作,仅管理员可维护流程资料');
    });

    test('普通用户未传文案时返回默认拒绝文案', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'user' });

        const result = await checkAdmin('u1');

        expect(result).toBe('无权限操作');
    });

    test('管理员返回null(放行)', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });

        const result = await checkAdmin('u-admin', '无权限访问操作日志');

        expect(result).toBeNull();
    });
});

// ==================== resolveIncludeStopped ====================

describe('resolveIncludeStopped', () => {
    test('未请求包含停用(非1)直接返回false,不查用户', async () => {
        const result = await resolveIncludeStopped('u1', undefined);

        expect(result).toBe(false);
        expect(repo('User').findOne).not.toHaveBeenCalled();
    });

    test('请求包含停用但缺用户ID返回false,不查用户', async () => {
        const result = await resolveIncludeStopped(undefined, 1);

        expect(result).toBe(false);
        expect(repo('User').findOne).not.toHaveBeenCalled();
    });

    test('普通用户请求包含停用被忽略,返回false', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'user' });

        const result = await resolveIncludeStopped('u1', 1);

        expect(result).toBe(false);
    });

    test('管理员请求包含停用返回true', async () => {
        repo('User').findOne.mockResolvedValue({ role: 'admin' });

        const result = await resolveIncludeStopped('u-admin', 1);

        expect(result).toBe(true);
    });
});
