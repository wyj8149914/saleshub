import { SalesOrderService } from '../../sale/salesOrder.service';

// ==================== Mock 基础设施 ====================

/** 审计日志 mock,避免测试触发真实日志写入(工厂内惰性转发,规避变量提升 TDZ) */
const mockRecordOperation = jest.fn().mockResolvedValue(undefined);

jest.mock('../../log', () => ({
    recordOperation: (...args: unknown[]) => mockRecordOperation(...args),
}));

/** 链式 QueryBuilder mock(列表/详情查询用) */
const mockQueryBuilder = {
    select: jest.fn(),
    leftJoin: jest.fn(),
    where: jest.fn(),
    andWhere: jest.fn(),
    orderBy: jest.fn(),
    limit: jest.fn(),
    offset: jest.fn(),
    getCount: jest.fn(),
    getRawMany: jest.fn(),
    getRawOne: jest.fn(),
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
const salesOrderService = new SalesOrderService();

beforeEach(() => {
    jest.clearAllMocks();
    for (const chainMethod of [
        mockQueryBuilder.select,
        mockQueryBuilder.leftJoin,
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
    for (const r of mockRepos.values()) {
        r.findOne.mockResolvedValue(null);
        r.find.mockResolvedValue([]);
    }
});

// ==================== bindInvoice(关联销项发票) ====================

describe('SalesOrderService.bindInvoice', () => {
    const dto = { user_id: 'u1', order_id: 'order1', invoice_id: 'inv-out-1' };

    const normalOrder = {
        order_id: 'order1',
        order_no: 'XS000001',
        invoice_id: null as string | null,
        status: 1,
    };
    const outputInvoice = { invoice_id: 'inv-out-1', invoice_direction: 2, status: 1 };

    test('订单不存在或已停用返回错误', async () => {
        repo('SalesOrder').findOne.mockResolvedValue(null);

        const result = await salesOrderService.bindInvoice(dto);

        expect(result).toEqual({ result: 1, msg: '销售订单不存在或已停用' });
        expect(repo('SalesOrder').update).not.toHaveBeenCalled();
    });

    test('重复关联同一发票幂等成功,不执行更新', async () => {
        repo('SalesOrder').findOne.mockResolvedValue({ ...normalOrder, invoice_id: 'inv-out-1' });

        const result = await salesOrderService.bindInvoice(dto);

        expect(result).toEqual({ result: 0, msg: 'success' });
        expect(repo('SalesOrder').update).not.toHaveBeenCalled();
    });

    test('发票不存在或已作废返回错误', async () => {
        repo('SalesOrder').findOne.mockResolvedValue(normalOrder);
        repo('Invoice').findOne.mockResolvedValue(null);

        const result = await salesOrderService.bindInvoice(dto);

        expect(result).toEqual({ result: 1, msg: '发票不存在或已作废' });
        expect(repo('SalesOrder').update).not.toHaveBeenCalled();
    });

    test('进项发票不可关联销售订单', async () => {
        repo('SalesOrder').findOne.mockResolvedValue(normalOrder);
        repo('Invoice').findOne.mockResolvedValue({
            invoice_id: 'inv-in-1',
            invoice_direction: 1,
            status: 1,
        });

        const result = await salesOrderService.bindInvoice({
            ...dto,
            invoice_id: 'inv-in-1',
        });

        expect(result).toEqual({ result: 1, msg: '仅销项发票可关联销售订单' });
        expect(repo('SalesOrder').update).not.toHaveBeenCalled();
    });

    test('发票已被其他订单关联时拒绝并提示订单编号', async () => {
        repo('SalesOrder')
            .findOne.mockResolvedValueOnce(normalOrder) // 目标订单
            .mockResolvedValueOnce({ order_id: 'order2', order_no: 'XS000002', status: 1 }); // 占用订单
        repo('Invoice').findOne.mockResolvedValue(outputInvoice);

        const result = await salesOrderService.bindInvoice(dto);

        expect(result.result).toBe(1);
        expect(result.msg).toContain('XS000002');
        expect(repo('SalesOrder').update).not.toHaveBeenCalled();
    });

    test('关联成功:回填发票ID并记录操作日志', async () => {
        repo('SalesOrder')
            .findOne.mockResolvedValueOnce(normalOrder) // 目标订单
            .mockResolvedValueOnce(null); // 无占用订单
        repo('Invoice').findOne.mockResolvedValue(outputInvoice);

        const result = await salesOrderService.bindInvoice(dto);

        expect(result).toEqual({ result: 0, msg: 'success' });
        expect(repo('SalesOrder').update).toHaveBeenCalledWith(
            { order_id: 'order1' },
            expect.objectContaining({ invoice_id: 'inv-out-1' })
        );
        expect(mockRecordOperation).toHaveBeenCalledWith(
            expect.objectContaining({
                operationType: 'ORDER',
                operationCode: 'bind_order_invoice',
                targetId: 'order1',
            })
        );
    });

    test('换绑:旧发票占用为自己时放行,直接替换为新发票', async () => {
        repo('SalesOrder')
            .findOne.mockResolvedValueOnce({ ...normalOrder, invoice_id: 'old-inv' }) // 目标订单(已绑旧票)
            .mockResolvedValueOnce({ order_id: 'order1', order_no: 'XS000001', status: 1 }); // 占用订单是自己
        repo('Invoice').findOne.mockResolvedValue(outputInvoice);

        const result = await salesOrderService.bindInvoice(dto);

        expect(result).toEqual({ result: 0, msg: 'success' });
        expect(repo('SalesOrder').update).toHaveBeenCalledWith(
            { order_id: 'order1' },
            expect.objectContaining({ invoice_id: 'inv-out-1' })
        );
    });
});

// ==================== list(列表联查发票号码) ====================

describe('SalesOrderService.list(关联发票号码)', () => {
    test('列表联查销项发票号码(invoice_number)', async () => {
        mockQueryBuilder.getRawMany.mockResolvedValue([{ order_id: 'order1' }]);

        await salesOrderService.list({ pageIndex: 1, pageSize: 10 } as never);

        expect(mockQueryBuilder.leftJoin).toHaveBeenCalledWith(
            expect.anything(),
            'invoice',
            'invoice.invoice_id = order.invoice_id'
        );
        expect(mockQueryBuilder.select).toHaveBeenCalledWith(
            expect.arrayContaining(['invoice.invoice_number AS invoice_number'])
        );
    });
});
