import { CustomerService } from '../customer.service';

// ==================== Mock 基础设施 ====================

/** 审计日志 mock,避免测试触发真实日志写入(工厂内惰性转发,规避变量提升 TDZ) */
const mockRecordOperation = jest.fn().mockResolvedValue(undefined);

jest.mock('../../log', () => ({
    recordOperation: (...args: unknown[]) => mockRecordOperation(...args),
}));

/** 链式 QueryBuilder mock(列表查询用) */
const mockQueryBuilder = {
    select: jest.fn(),
    where: jest.fn(),
    andWhere: jest.fn(),
    orderBy: jest.fn(),
    limit: jest.fn(),
    offset: jest.fn(),
    getCount: jest.fn(),
    getRawMany: jest.fn(),
};

/** 各实体仓储 mock,按实体类名路由 */
const mockRepos = new Map<string, Record<string, jest.Mock>>();

function getMockRepo(entityName: string): Record<string, jest.Mock> {
    if (!mockRepos.has(entityName)) {
        mockRepos.set(entityName, {
            findOne: jest.fn(),
            find: jest.fn(),
            update: jest.fn(),
            save: jest.fn(),
            create: jest.fn(),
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

/** 取某实体仓储 mock */
function repo(entityName: string): Record<string, jest.Mock> {
    return getMockRepo(entityName);
}

/** 被测服务实例(mock 基础设施就绪后再实例化,类字段初始化时获取仓储) */
const customerService = new CustomerService();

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
    for (const r of mockRepos.values()) {
        r.findOne.mockResolvedValue(null);
        r.find.mockResolvedValue([]);
        r.update.mockResolvedValue(undefined);
    }
});

// ==================== create(新建客户) ====================

describe('CustomerService.create', () => {
    const dto = {
        customer_name: '广东明阳薄膜科技有限公司',
        contact_name: '吴博',
        contact_phone: '0760-28112299',
        address: '中山市火炬开发区',
        remark: '重点客户',
    };

    test('保存成功并返回客户ID', async () => {
        // 仓储 create 为单参数调用(深部分对象),透传返回以便断言
        repo('Customer').create.mockImplementation((obj: Record<string, unknown>) => ({ ...obj }));
        repo('Customer').save.mockImplementation(async (entity: { customer_id: string }) => entity);

        const result = await customerService.create(dto);

        expect(result.result).toBe(0);
        expect(result.datas?.customer_id).toBeTruthy();
        const saved = repo('Customer').save.mock.calls[0][0];
        expect(saved.customer_name).toBe(dto.customer_name);
        expect(saved.status).toBe(1);
        expect(mockRecordOperation).toHaveBeenCalled();
    });

    test('客户名称已存在时拒绝新建', async () => {
        repo('Customer').findOne.mockResolvedValue({ customer_id: 'exists' });

        const result = await customerService.create(dto);

        expect(result).toEqual({ result: 1, msg: '客户名称已存在' });
        expect(repo('Customer').save).not.toHaveBeenCalled();
    });
});

// ==================== update(修改客户) ====================

describe('CustomerService.update', () => {
    const dto = { customer_id: 'c1', contact_name: '吴先生', contact_phone: '13800000000' };

    test('客户不存在或已停用返回错误', async () => {
        repo('Customer').findOne.mockResolvedValue(null);

        const result = await customerService.update(dto);

        expect(result).toEqual({ result: 1, msg: '客户档案不存在或已停用' });
        expect(repo('Customer').update).not.toHaveBeenCalled();
    });

    test('仅更新传入字段,未传字段保留原值', async () => {
        repo('Customer').findOne.mockResolvedValue({
            customer_id: 'c1',
            customer_name: '广东明阳',
            contact_name: '吴博',
            contact_phone: '0760-28112299',
            address: '中山市',
            remark: null,
        });

        const result = await customerService.update(dto);

        expect(result).toEqual({ result: 0, msg: 'success' });
        const updateArgs = repo('Customer').update.mock.calls[0];
        expect(updateArgs[0]).toEqual({ customer_id: 'c1' });
        expect(updateArgs[1]).toMatchObject({
            contact_name: '吴先生',
            contact_phone: '13800000000',
            customer_name: '广东明阳',
            address: '中山市',
        });
    });

    test('改名与其他客户重名时拒绝', async () => {
        repo('Customer')
            .findOne.mockResolvedValueOnce({
                customer_id: 'c1',
                customer_name: '广东明阳',
                contact_name: '吴博',
                contact_phone: '0760-28112299',
                address: '中山市',
                remark: null,
            })
            .mockResolvedValueOnce({ customer_id: 'c2' });

        const result = await customerService.update({
            customer_id: 'c1',
            customer_name: '广东明阳薄膜科技有限公司',
        });

        expect(result).toEqual({ result: 1, msg: '客户名称已存在' });
        expect(repo('Customer').update).not.toHaveBeenCalled();
    });
});

// ==================== list(客户列表) ====================

describe('CustomerService.list', () => {
    test('默认只查正常状态', async () => {
        await customerService.list({ pageIndex: 1, pageSize: 10 } as never);

        expect(mockQueryBuilder.where).toHaveBeenCalledWith('customer.status = :status', {
            status: 1,
        });
        expect(mockQueryBuilder.andWhere).not.toHaveBeenCalled();
    });

    test('传 status=2 查停用列表,关键字模糊匹配名称与电话', async () => {
        await customerService.list({
            pageIndex: 1,
            pageSize: 10,
            status: 2,
            keyword: '明阳',
        } as never);

        expect(mockQueryBuilder.where).toHaveBeenCalledWith('customer.status = :status', {
            status: 2,
        });
        expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
            expect.stringContaining('customer_name LIKE'),
            expect.objectContaining({ keyword: '%明阳%' })
        );
    });
});

// ==================== updateStatus(停用/启用) ====================

describe('CustomerService.updateStatus', () => {
    test('客户不存在返回错误', async () => {
        repo('Customer').findOne.mockResolvedValue(null);

        const result = await customerService.updateStatus({ customer_id: 'c1', status: 2 });

        expect(result).toEqual({ result: 1, msg: '客户档案不存在' });
        expect(repo('Customer').update).not.toHaveBeenCalled();
    });

    test('重复设置同状态幂等成功,不执行更新', async () => {
        repo('Customer').findOne.mockResolvedValue({ customer_id: 'c1', status: 1 });

        const result = await customerService.updateStatus({ customer_id: 'c1', status: 1 });

        expect(result).toEqual({ result: 0, msg: 'success' });
        expect(repo('Customer').update).not.toHaveBeenCalled();
    });

    test('停用客户成功', async () => {
        repo('Customer').findOne.mockResolvedValue({ customer_id: 'c1', status: 1 });

        const result = await customerService.updateStatus({ customer_id: 'c1', status: 2 });

        expect(result).toEqual({ result: 0, msg: 'success' });
        expect(repo('Customer').update).toHaveBeenCalledWith(
            { customer_id: 'c1' },
            expect.objectContaining({ status: 2 })
        );
        expect(mockRecordOperation).toHaveBeenCalled();
    });

    test('启用停用客户成功', async () => {
        repo('Customer').findOne.mockResolvedValue({ customer_id: 'c1', status: 2 });

        const result = await customerService.updateStatus({ customer_id: 'c1', status: 1 });

        expect(result).toEqual({ result: 0, msg: 'success' });
        expect(repo('Customer').update).toHaveBeenCalledWith(
            { customer_id: 'c1' },
            expect.objectContaining({ status: 1 })
        );
    });
});
