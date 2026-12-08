import dayjs from 'dayjs';
import { QuotationService } from '../quotation.service';

// ==================== Mock 基础设施 ====================

/** 审计日志 mock,避免测试触发真实日志写入(工厂内惰性转发,规避变量提升 TDZ) */
const mockRecordOperation = jest.fn().mockResolvedValue(undefined);

jest.mock('../../log', () => ({
    recordOperation: (...args: unknown[]) => mockRecordOperation(...args),
}));

/**
 * 文件服务 mock:file.service 在模块加载时即自实例化(类字段取仓储),
 * 会触发本文件 mockRepos 声明前的 TDZ;且 PDF 上传不在测试范围
 */
jest.mock('../../file.service', () => ({
    fileService: { upload: jest.fn().mockResolvedValue({ result: 0 }) },
}));

/**
 * puppeteer 为纯 ESM 包,jest(CJS)无法解析其导出;
 * 浏览器渲染不在测试范围,直接 mock 掉 launch
 */
jest.mock('puppeteer', () => ({
    __esModule: true,
    default: { launch: jest.fn() },
}));

/** 链式 QueryBuilder mock(列表/详情/编号查询用) */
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

/** 事务管理器 mock(create/update 成交流程用,create 透传传入对象) */
const mockManager = {
    create: jest.fn(),
    save: jest.fn(),
    update: jest.fn(),
    createQueryBuilder: jest.fn(() => mockQueryBuilder),
};

// 服务模块加载时即通过 AppDataSource.getRepository 获取仓储,须在导入前完成 mock
jest.mock('../../../config/database.config', () => ({
    AppDataSource: {
        getRepository: (entity: { name: string }) => getMockRepo(entity.name),
        transaction: jest.fn(),
    },
}));

import { AppDataSource } from '../../../config/database.config';

/** 取某实体仓储 mock */
function repo(entityName: string): Record<string, jest.Mock> {
    return getMockRepo(entityName);
}

/** 被测服务实例(mock 基础设施就绪后再实例化,类字段初始化时获取仓储) */
const quotationService = new QuotationService();

/** 测试用客户档案 */
const normalCustomer = {
    customer_id: 'cust1',
    customer_name: '广东明阳薄膜科技有限公司',
    contact_name: '吴博',
    contact_phone: '0760-28112299',
    address: '中山市火炬开发区火炬大道13号之二(1层)',
    status: 1,
};

/** 测试用报价明细(2000片 × 7元 = 14000元) */
const dtoItems = [
    {
        product_name: '底电池半成品',
        spec1: '规格A',
        unit: '片',
        quantity: 2000,
        price: 7,
    },
];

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
    for (const r of mockRepos.values()) {
        r.findOne.mockResolvedValue(null);
        r.find.mockResolvedValue([]);
        r.update.mockResolvedValue(undefined);
    }
    mockManager.create.mockImplementation((_cls, obj) => ({ ...obj }));
    mockManager.save.mockResolvedValue(undefined);
    mockManager.update.mockResolvedValue(undefined);
    (AppDataSource.transaction as jest.Mock).mockImplementation(async (cb) => cb(mockManager));
});

// ==================== create(新建报价单) ====================

describe('QuotationService.create', () => {
    const dto = {
        user_id: 'u1',
        customer_id: 'cust1',
        quote_date: '2026-12-04',
        valid_days: 15,
        items: dtoItems,
    };

    test('客户档案不存在或已停用返回错误', async () => {
        repo('Customer').findOne.mockResolvedValue(null);

        const result = await quotationService.create(dto);

        expect(result).toEqual({ result: 1, msg: '客户档案不存在或已停用' });
        expect(AppDataSource.transaction).not.toHaveBeenCalled();
    });

    test('编号按 BJ+当日日期+3位序号 生成,当日无单从001开始', async () => {
        repo('Customer').findOne.mockResolvedValue(normalCustomer);
        mockQueryBuilder.getRawOne.mockResolvedValue(null);

        const result = await quotationService.create(dto);

        expect(result.result).toBe(0);
        expect(result.datas?.quote_no).toBe(`BJ${dayjs().format('YYYYMMDD')}001`);
    });

    test('当日已有单时序号递增', async () => {
        repo('Customer').findOne.mockResolvedValue(normalCustomer);
        mockQueryBuilder.getRawOne.mockResolvedValue({ maxNum: 3 });

        const result = await quotationService.create(dto);

        expect(result.datas?.quote_no).toBe(`BJ${dayjs().format('YYYYMMDD')}004`);
    });

    test('当日编号达999上限返回错误', async () => {
        repo('Customer').findOne.mockResolvedValue(normalCustomer);
        mockQueryBuilder.getRawOne.mockResolvedValue({ maxNum: 999 });

        const result = await quotationService.create(dto);

        expect(result).toEqual({ result: 1, msg: '报价单编号已达当日上限' });
    });

    test('客户信息带出快照,总金额由明细自动合计,不信任客户端', async () => {
        repo('Customer').findOne.mockResolvedValue(normalCustomer);
        mockQueryBuilder.getRawOne.mockResolvedValue(null);

        const result = await quotationService.create(dto);

        expect(result.result).toBe(0);
        const quoteArg = mockManager.create.mock.calls.find(
            (call) => call[1]?.quote_no !== undefined
        )![1];
        expect(quoteArg).toMatchObject({
            customer_name: normalCustomer.customer_name,
            customer_address: normalCustomer.address,
            contact_name: normalCustomer.contact_name,
            contact_phone: normalCustomer.contact_phone,
            total_amount: '14000.00',
            biz_status: 1,
            valid_days: 15,
        });
        // 明细行金额服务端计算落库
        const itemArg = mockManager.create.mock.calls.find(
            (call) => call[1]?.product_name !== undefined
        )![1];
        expect(itemArg).toMatchObject({ quantity: 2000, price: '7.00', amount: '14000.00' });
        expect(mockRecordOperation).toHaveBeenCalled();
    });
});

// ==================== update(修改报价单) ====================

describe('QuotationService.update', () => {
    const successQuote = {
        quote_id: 'q1',
        quote_no: 'BJ20261204001',
        customer_id: 'cust1',
        customer_name: '广东明阳',
        biz_status: 2,
        status: 1,
        total_amount: '14000.00',
        valid_days: 15,
    };

    test('报价单不存在或已停用返回错误', async () => {
        repo('Quotation').findOne.mockResolvedValue(null);

        const result = await quotationService.update({
            user_id: 'u1',
            quote_id: 'q1',
            delivery_note: 'x',
        });

        expect(result).toEqual({ result: 1, msg: '报价单不存在或已停用' });
    });

    test('已成交报价单不可修改明细/客户/报价日期', async () => {
        repo('Quotation').findOne.mockResolvedValue(successQuote);

        const result = await quotationService.update({
            user_id: 'u1',
            quote_id: 'q1',
            items: dtoItems,
        });

        expect(result).toEqual({ result: 1, msg: '已成交报价单不可修改明细、客户或报价日期' });
        expect(AppDataSource.transaction).not.toHaveBeenCalled();
    });

    test('已成交报价单允许修改说明类字段', async () => {
        repo('Quotation').findOne.mockResolvedValue(successQuote);

        const result = await quotationService.update({
            user_id: 'u1',
            quote_id: 'q1',
            delivery_note: '货期7天内',
        });

        expect(result).toEqual({ result: 0, msg: 'success' });
        expect(mockManager.update).toHaveBeenCalledWith(
            expect.anything(),
            { quote_id: 'q1' },
            expect.objectContaining({ delivery_note: '货期7天内' })
        );
    });

    test('传入 items 时整单替换明细并重算总金额', async () => {
        repo('Quotation').findOne.mockResolvedValue({ ...successQuote, biz_status: 1 });
        repo('QuotationItem').update.mockResolvedValue(undefined);

        const result = await quotationService.update({
            user_id: 'u1',
            quote_id: 'q1',
            items: dtoItems,
        });

        expect(result).toEqual({ result: 0, msg: 'success' });
        // 旧行软删(manager.update 对明细行置停用) + 新行写入 + 主表总金额重算
        expect(mockManager.update).toHaveBeenCalledWith(
            expect.anything(),
            { quote_id: 'q1', status: 1 },
            expect.objectContaining({ status: 2 })
        );
        expect(mockManager.update).toHaveBeenCalledWith(
            expect.anything(),
            { quote_id: 'q1' },
            expect.objectContaining({ total_amount: '14000.00' })
        );
        // 新行写入
        expect(mockManager.save).toHaveBeenCalled();
    });

    test('换客户时重新带出快照', async () => {
        repo('Quotation').findOne.mockResolvedValue({ ...successQuote, biz_status: 1 });
        repo('Customer').findOne.mockResolvedValue(normalCustomer);

        const result = await quotationService.update({
            user_id: 'u1',
            quote_id: 'q1',
            customer_id: 'cust1',
        });

        expect(result).toEqual({ result: 0, msg: 'success' });
        expect(mockManager.update).toHaveBeenCalledWith(
            expect.anything(),
            { quote_id: 'q1' },
            expect.objectContaining({
                customer_name: normalCustomer.customer_name,
                contact_phone: normalCustomer.contact_phone,
            })
        );
    });
});

// ==================== list / detail / delete ====================

describe('QuotationService.list', () => {
    test('只查正常状态,支持业务状态与关键字筛选', async () => {
        await quotationService.list({
            pageIndex: 1,
            pageSize: 10,
            biz_status: 2,
            keyword: '明阳',
        } as never);

        expect(mockQueryBuilder.where).toHaveBeenCalledWith('quote.status = :status', {
            status: 1,
        });
        expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith('quote.biz_status = :bizStatus', {
            bizStatus: 2,
        });
        expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
            expect.stringContaining('quote_no LIKE'),
            expect.objectContaining({ keyword: '%明阳%' })
        );
    });
});

describe('QuotationService.detail', () => {
    test('返回主表字段与明细行', async () => {
        mockQueryBuilder.getRawOne.mockResolvedValue({
            quote_id: 'q1',
            quote_no: 'BJ20261204001',
            total_amount: '14000.00',
            biz_status: 1,
        });
        repo('QuotationItem').find.mockResolvedValue([
            { item_id: 'i1', product_name: '底电池半成品', quantity: 2000 },
        ]);

        const result = await quotationService.detail({ quote_id: 'q1' });

        expect(result.result).toBe(0);
        expect(result.datas?.items).toHaveLength(1);
        expect(repo('QuotationItem').find).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { quote_id: 'q1', status: 1 },
            })
        );
    });

    test('报价单不存在返回错误', async () => {
        mockQueryBuilder.getRawOne.mockResolvedValue(null);

        const result = await quotationService.detail({ quote_id: 'q1' });

        expect(result).toEqual({ result: 1, msg: '报价单不存在' });
    });
});

describe('QuotationService.delete', () => {
    test('软删除置为停用状态', async () => {
        repo('Quotation').findOne.mockResolvedValue({
            quote_id: 'q1',
            quote_no: 'BJ20261204001',
            status: 1,
        });

        const result = await quotationService.delete({ quote_id: 'q1' });

        expect(result).toEqual({ result: 0, msg: 'success' });
        expect(repo('Quotation').update).toHaveBeenCalledWith(
            { quote_id: 'q1' },
            expect.objectContaining({ status: 2 })
        );
    });
});

// ==================== updateBizStatus(状态变更与成交联动) ====================

describe('QuotationService.updateBizStatus', () => {
    const baseQuote = {
        quote_id: 'q1',
        quote_no: 'BJ20261204001',
        customer_id: 'cust1',
        customer_name: '广东明阳',
        customer_address: '中山市火炬开发区火炬大道13号之二(1层)',
        contact_name: '吴博',
        contact_phone: '0760-28112299',
        total_amount: '14000.00',
        delivery_note: '货期7天内',
        invoice_note: null,
        valid_days: 15,
        biz_status: 1,
        status: 1,
    };

    test('报价单不存在返回错误', async () => {
        repo('Quotation').findOne.mockResolvedValue(null);

        const result = await quotationService.updateBizStatus({
            user_id: 'u1',
            quote_id: 'q1',
            biz_status: 2,
        });

        expect(result).toEqual({ result: 1, msg: '报价单不存在或已停用' });
    });

    test('非成交状态重复设置幂等成功,不执行更新', async () => {
        repo('Quotation').findOne.mockResolvedValue(baseQuote);

        const result = await quotationService.updateBizStatus({
            user_id: 'u1',
            quote_id: 'q1',
            biz_status: 1,
        });

        expect(result).toEqual({ result: 0, msg: 'success' });
        expect(repo('Quotation').update).not.toHaveBeenCalled();
    });

    test('标记未成交仅更新状态', async () => {
        repo('Quotation').findOne.mockResolvedValue(baseQuote);

        const result = await quotationService.updateBizStatus({
            user_id: 'u1',
            quote_id: 'q1',
            biz_status: 3,
        });

        expect(result).toEqual({ result: 0, msg: 'success' });
        expect(repo('Quotation').update).toHaveBeenCalledWith(
            { quote_id: 'q1' },
            expect.objectContaining({ biz_status: 3 })
        );
        expect(AppDataSource.transaction).not.toHaveBeenCalled();
    });

    test('成交生成订单:客户取快照/金额取总金额/来源与说明写入备注/交货日期留空', async () => {
        repo('Quotation').findOne.mockResolvedValue(baseQuote);
        repo('SalesOrder').findOne.mockResolvedValue(null);
        mockQueryBuilder.getRawOne.mockResolvedValue(null);

        const result = await quotationService.updateBizStatus({
            user_id: 'u1',
            quote_id: 'q1',
            biz_status: 2,
            order_title: '明阳底电池采购',
        });

        expect(result.result).toBe(0);
        expect(result.datas).toMatchObject({
            order_created: true,
            order_no: `XS${dayjs().format('YYYYMMDD')}001`,
        });
        const orderArg = mockManager.create.mock.calls.find(
            (call) => call[1]?.order_no !== undefined
        )![1];
        expect(orderArg).toMatchObject({
            order_title: '明阳底电池采购',
            customer_id: baseQuote.customer_id,
            customer_name: baseQuote.customer_name,
            contact_name: baseQuote.contact_name,
            contact_phone: baseQuote.contact_phone,
            contact_address: baseQuote.customer_address,
            amount: '14000.00',
            received_amount: '0.00',
            delivery_date: null,
            quote_id: 'q1',
            remark: expect.stringContaining('来源报价单BJ20261204001'),
        });
        expect(orderArg.remark).toContain('货期:货期7天内');
        // 报价单同步置为成交
        expect(mockManager.update).toHaveBeenCalledWith(
            expect.anything(),
            { quote_id: 'q1' },
            expect.objectContaining({ biz_status: 2 })
        );
        expect(mockRecordOperation).toHaveBeenCalled();
    });

    test('订单名称不传时按客户名称生成默认值', async () => {
        repo('Quotation').findOne.mockResolvedValue(baseQuote);
        repo('SalesOrder').findOne.mockResolvedValue(null);
        mockQueryBuilder.getRawOne.mockResolvedValue(null);

        await quotationService.updateBizStatus({
            user_id: 'u1',
            quote_id: 'q1',
            biz_status: 2,
        });

        const orderArg = mockManager.create.mock.calls.find(
            (call) => call[1]?.order_no !== undefined
        )![1];
        expect(orderArg.order_title).toBe('广东明阳-销售订单');
    });

    test('重复成交不重复生成订单,直接关联既有订单', async () => {
        repo('Quotation').findOne.mockResolvedValue({ ...baseQuote, biz_status: 2 });
        repo('SalesOrder').findOne.mockResolvedValue({
            order_id: 'o1',
            order_no: 'XS000009',
        });

        const result = await quotationService.updateBizStatus({
            user_id: 'u1',
            quote_id: 'q1',
            biz_status: 2,
        });

        expect(result.result).toBe(0);
        expect(result.msg).toContain('XS000009');
        expect(result.datas).toMatchObject({ order_id: 'o1', order_created: false });
        expect(AppDataSource.transaction).not.toHaveBeenCalled();
    });

    test('状态改回未成交后订单保留,再次成交关联既有订单', async () => {
        // 改回未成交:只更新状态,不删订单
        repo('Quotation').findOne.mockResolvedValue({ ...baseQuote, biz_status: 2 });

        const revert = await quotationService.updateBizStatus({
            user_id: 'u1',
            quote_id: 'q1',
            biz_status: 3,
        });

        expect(revert).toEqual({ result: 0, msg: 'success' });
        expect(repo('SalesOrder').findOne).not.toHaveBeenCalled();

        // 再次成交:发现既有订单,直接关联
        repo('Quotation').findOne.mockResolvedValue({ ...baseQuote, biz_status: 3 });
        repo('SalesOrder').findOne.mockResolvedValue({ order_id: 'o1', order_no: 'XS000009' });

        const again = await quotationService.updateBizStatus({
            user_id: 'u1',
            quote_id: 'q1',
            biz_status: 2,
        });

        expect(again.datas).toMatchObject({ order_id: 'o1', order_created: false });
        // 报价单恢复成交状态
        expect(repo('Quotation').update).toHaveBeenCalledWith(
            { quote_id: 'q1' },
            expect.objectContaining({ biz_status: 2 })
        );
    });
});
