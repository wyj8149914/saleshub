import dayjs from 'dayjs';
import { ContractService } from '../contract.service';

// ==================== Mock 基础设施 ====================

/** 审计日志 mock,避免测试触发真实日志写入 */
const mockRecordOperation = jest.fn().mockResolvedValue(undefined);

jest.mock('../../log', () => ({
    recordOperation: (...args: unknown[]) => mockRecordOperation(...args),
}));

/** MinIO 配置 mock:仅用纯函数 generateFileUrl,避免真实环境配置依赖 */
jest.mock('../../../config/minio.config', () => ({
    generateFileUrl: (objectName: string) => `http://minio.test/${objectName}`,
}));

/** 链式 QueryBuilder mock(列表/详情/编号查询用) */
const mockQueryBuilder = {
    select: jest.fn(),
    where: jest.fn(),
    andWhere: jest.fn(),
    orderBy: jest.fn(),
    addOrderBy: jest.fn(),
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

/** 事务管理器 mock(create/update 用,create 透传传入对象) */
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
const contractService = new ContractService();

/** 当前年份(编号断言用) */
const YEAR = dayjs().format('YYYY');

/** 测试用收入合同(已存在,正常状态) */
const incomeContract = {
    contract_id: 'c1',
    contract_no: '2026SR-1001',
    category: 1,
    sub_type: '销售合同',
    description: '底电池销售合同',
    sign_date: new Date('2026-12-14T00:00:00'),
    counterparty: '广东明阳薄膜科技有限公司',
    invoice_ids: ['inv1'],
    attachments: null,
    contract_status: 1,
    status: 1,
};

beforeEach(() => {
    jest.clearAllMocks();
    for (const chainMethod of [
        mockQueryBuilder.select,
        mockQueryBuilder.where,
        mockQueryBuilder.andWhere,
        mockQueryBuilder.orderBy,
        mockQueryBuilder.addOrderBy,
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

// ==================== create(新建合同) ====================

describe('ContractService.create', () => {
    const incomeDto = {
        user_id: 'u1',
        category: 1,
        sub_type: '销售合同',
        description: '底电池销售合同',
        sign_date: '2026-12-14',
        counterparty: '广东明阳薄膜科技有限公司',
        items: [{ product_name: '底电池', product_code: 'P001', sn_codes: ['SN001', 'SN002'] }],
    };

    test('收入/支出类缺少对方单位返回错误', async () => {
        const result = await contractService.create({ ...incomeDto, counterparty: undefined });

        expect(result).toEqual({ result: 1, msg: '收入类合同必须填写对方单位' });
        expect(AppDataSource.transaction).not.toHaveBeenCalled();
    });

    test('分类专属字段传错归属返回错误(汇款方式仅支出类)', async () => {
        const result = await contractService.create({ ...incomeDto, remit_type: 1 });

        expect(result).toEqual({ result: 1, msg: '「汇款方式」仅支出类合同可填写' });
        expect(AppDataSource.transaction).not.toHaveBeenCalled();
    });

    test('非收入类传合同明细返回错误', async () => {
        const result = await contractService.create({
            user_id: 'u1',
            category: 2,
            description: '采购合同',
            sign_date: '2026-12-14',
            counterparty: '供应商A',
            items: [{ product_name: '不该出现' }],
        });

        expect(result).toEqual({ result: 1, msg: '仅收入类合同可填写合同明细' });
    });

    test('子类型不在该分类固定选项内返回错误', async () => {
        const result = await contractService.create({ ...incomeDto, sub_type: '采购' });

        expect(result).toEqual({ result: 1, msg: '子类型不在该分类的固定选项内' });
    });

    test('编号按 年份+分类前缀+4位序号 生成,无存量从1001开始', async () => {
        mockQueryBuilder.getRawOne.mockResolvedValue(null);

        const result = await contractService.create(incomeDto);

        expect(result.result).toBe(0);
        expect(result.datas?.contract_no).toBe(`${YEAR}SR-1001`);
    });

    test('同年前缀已有单时序号递增', async () => {
        mockQueryBuilder.getRawOne.mockResolvedValue({ maxNum: 1003 });

        const result = await contractService.create(incomeDto);

        expect(result.datas?.contract_no).toBe(`${YEAR}SR-1004`);
    });

    test('支出类编号使用ZC前缀', async () => {
        mockQueryBuilder.getRawOne.mockResolvedValue(null);

        const result = await contractService.create({
            user_id: 'u1',
            category: 2,
            description: '采购合同',
            sign_date: '2026-12-14',
            counterparty: '供应商A',
        });

        expect(result.datas?.contract_no).toBe(`${YEAR}ZC-1001`);
    });

    test('年度编号达9999上限返回错误', async () => {
        mockQueryBuilder.getRawOne.mockResolvedValue({ maxNum: 9999 });

        const result = await contractService.create(incomeDto);

        expect(result).toEqual({ result: 1, msg: '合同编号已达年度上限' });
    });

    test('收入类落库携带明细行,SN码数组与排序号按填写顺序', async () => {
        mockQueryBuilder.getRawOne.mockResolvedValue(null);

        const result = await contractService.create(incomeDto);

        expect(result.result).toBe(0);
        const itemArg = mockManager.create.mock.calls.find(
            (call) => call[1]?.product_name !== undefined
        )![1];
        expect(itemArg).toMatchObject({
            product_name: '底电池',
            product_code: 'P001',
            sn_codes: ['SN001', 'SN002'],
            sort_order: 0,
        });
        expect(mockRecordOperation).toHaveBeenCalled();
    });

    test('金额转两位小数字符串,未传金额落库为null', async () => {
        mockQueryBuilder.getRawOne.mockResolvedValue(null);

        await contractService.create({ ...incomeDto, prepay_amount: 5000.5, total_amount: 10000 });

        const contractArg = mockManager.create.mock.calls.find(
            (call) => call[1]?.contract_no !== undefined
        )![1];
        expect(contractArg).toMatchObject({
            prepay_amount: '5000.50',
            total_amount: '10000.00',
            final_amount: null,
            contract_status: 1,
            status: 1,
        });
    });

    test('人力类极简登记:金额/对方单位等专属字段传错归属被拦截', async () => {
        const result = await contractService.create({
            user_id: 'u1',
            category: 3,
            description: '劳动合同-张三',
            sign_date: '2026-12-14',
            counterparty: '张三',
        });

        expect(result).toEqual({ result: 1, msg: '「对方单位」仅收入/支出类合同可填写' });
    });
});

// ==================== update(修改合同) ====================

describe('ContractService.update', () => {
    test('合同不存在或已停用返回错误', async () => {
        repo('Contract').findOne.mockResolvedValue(null);

        const result = await contractService.update({ user_id: 'u1', contract_id: 'c1' });

        expect(result).toEqual({ result: 1, msg: '合同不存在或已停用' });
    });

    test('修改字段按合同既有分类校验归属', async () => {
        repo('Contract').findOne.mockResolvedValue(incomeContract);

        const result = await contractService.update({
            user_id: 'u1',
            contract_id: 'c1',
            remit_type: 1,
        });

        expect(result).toEqual({ result: 1, msg: '「汇款方式」仅支出类合同可填写' });
    });

    test('非收入类传入明细整单替换被拦截', async () => {
        repo('Contract').findOne.mockResolvedValue({ ...incomeContract, category: 2 });

        const result = await contractService.update({
            user_id: 'u1',
            contract_id: 'c1',
            items: [{ product_name: 'A' }],
        });

        expect(result).toEqual({ result: 1, msg: '仅收入类合同可填写合同明细' });
    });

    test('收入类传items时旧行软删并写入新行', async () => {
        repo('Contract').findOne.mockResolvedValue(incomeContract);

        const result = await contractService.update({
            user_id: 'u1',
            contract_id: 'c1',
            items: [{ product_name: '新底电池' }],
        });

        expect(result.result).toBe(0);
        expect(mockManager.update).toHaveBeenCalledWith(
            expect.anything(),
            { contract_id: 'c1', status: 1 },
            { status: 2, update_time: expect.any(Date) }
        );
        expect(mockManager.save).toHaveBeenCalled();
        const itemArg = mockManager.create.mock.calls.find(
            (call) => call[1]?.product_name !== undefined
        )![1];
        expect(itemArg).toMatchObject({ product_name: '新底电池', sort_order: 0 });
    });
});

// ==================== list(合同列表) ====================

describe('ContractService.list', () => {
    test('按分类过滤且按签订日期降序', async () => {
        const result = await contractService.list({ pageIndex: 1, pageSize: 10, category: 1 });

        expect(result.result).toBe(0);
        expect(mockQueryBuilder.where).toHaveBeenCalledWith(
            'contract.status = :status AND contract.category = :category',
            { status: 1, category: 1 }
        );
        expect(mockQueryBuilder.orderBy).toHaveBeenCalledWith('contract.sign_date', 'DESC');
        expect(mockQueryBuilder.addOrderBy).toHaveBeenCalledWith('contract.create_time', 'DESC');
    });

    test('关键字对编号/对方单位/描述模糊匹配', async () => {
        await contractService.list({ pageIndex: 1, pageSize: 10, category: 1, keyword: '明阳' });

        expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
            expect.stringContaining('contract.contract_no LIKE'),
            { keyword: '%明阳%' }
        );
    });

    test('合同状态筛选生效', async () => {
        await contractService.list({
            pageIndex: 1,
            pageSize: 10,
            category: 1,
            contract_status: 2,
        });

        expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
            'contract.contract_status = :contractStatus',
            { contractStatus: 2 }
        );
    });
});

// ==================== detail(合同详情) ====================

describe('ContractService.detail', () => {
    const rawDetail = {
        contract_id: 'c1',
        contract_no: '2026SR-1001',
        category: 1,
        sign_date: new Date('2026-12-14T00:00:00'),
        end_date: null,
        planned_end_date: null,
        remind_date: null,
        attachments: ['f1'],
        invoice_ids: ['i1', 'i2'],
        contract_status: 1,
        status: 1,
    };

    test('合同不存在返回错误', async () => {
        mockQueryBuilder.getRawOne.mockResolvedValue(null);

        const result = await contractService.detail({ contract_id: 'c1' });

        expect(result).toEqual({ result: 1, msg: '合同不存在' });
    });

    test('非收入类不返回明细行', async () => {
        mockQueryBuilder.getRawOne.mockResolvedValue({ ...rawDetail, category: 2 });

        const result = await contractService.detail({ contract_id: 'c1' });

        expect(result.datas?.items).toEqual([]);
    });

    test('附件解析为可预览地址,失效ID静默跳过', async () => {
        mockQueryBuilder.getRawOne.mockResolvedValue(rawDetail);
        repo('MinioFile').find.mockResolvedValue([
            { relation_id: 'f1', object_name: '202612/hash.pdf', original_name: '合同扫描件.pdf' },
        ]);

        const result = await contractService.detail({ contract_id: 'c1' });

        expect(result.datas?.attachments).toEqual([
            {
                relation_id: 'f1',
                file_name: '合同扫描件.pdf',
                url: 'http://minio.test/202612/hash.pdf',
            },
        ]);
    });

    test('已绑发票摘要按绑定顺序返回', async () => {
        mockQueryBuilder.getRawOne.mockResolvedValue(rawDetail);
        mockQueryBuilder.getRawMany.mockResolvedValue([
            {
                invoice_id: 'i2',
                invoice_number: 'INV002',
                invoice_date: '2026-12-10',
                total_amount: '200.00',
                seller_name: null,
                buyer_name: null,
            },
            {
                invoice_id: 'i1',
                invoice_number: 'INV001',
                invoice_date: '2026-12-01',
                total_amount: '100.00',
                seller_name: null,
                buyer_name: null,
            },
        ]);

        const result = await contractService.detail({ contract_id: 'c1' });

        expect(result.datas?.invoices.map((inv) => inv.invoice_id)).toEqual(['i1', 'i2']);
    });
});

// ==================== delete(删除合同) ====================

describe('ContractService.delete', () => {
    test('软删除置status为2', async () => {
        repo('Contract').findOne.mockResolvedValue(incomeContract);

        const result = await contractService.delete({ user_id: 'u1', contract_id: 'c1' });

        expect(result.result).toBe(0);
        expect(repo('Contract').update).toHaveBeenCalledWith(
            { contract_id: 'c1' },
            { status: 2, update_time: expect.any(Date) }
        );
    });

    test('合同不存在或已停用返回错误', async () => {
        repo('Contract').findOne.mockResolvedValue(null);

        const result = await contractService.delete({ user_id: 'u1', contract_id: 'c1' });

        expect(result).toEqual({ result: 1, msg: '合同不存在或已停用' });
    });
});

// ==================== updateStatus(合同状态变更) ====================

describe('ContractService.updateStatus', () => {
    test('执行中置为已终止', async () => {
        repo('Contract').findOne.mockResolvedValue(incomeContract);

        const result = await contractService.updateStatus({
            user_id: 'u1',
            contract_id: 'c1',
            contract_status: 2,
        });

        expect(result.result).toBe(0);
        expect(repo('Contract').update).toHaveBeenCalledWith(
            { contract_id: 'c1' },
            { contract_status: 2, update_time: expect.any(Date) }
        );
    });

    test('传入相同状态幂等成功,不触发更新', async () => {
        repo('Contract').findOne.mockResolvedValue(incomeContract);

        const result = await contractService.updateStatus({
            user_id: 'u1',
            contract_id: 'c1',
            contract_status: 1,
        });

        expect(result).toEqual({ result: 0, msg: 'success' });
        expect(repo('Contract').update).not.toHaveBeenCalled();
    });
});

// ==================== bindInvoices(绑定发票) ====================

describe('ContractService.bindInvoices', () => {
    test('人力/资产/其他分类不支持关联发票', async () => {
        repo('Contract').findOne.mockResolvedValue({ ...incomeContract, category: 3 });

        const result = await contractService.bindInvoices({
            user_id: 'u1',
            contract_id: 'c1',
            invoice_ids: ['inv2'],
        });

        expect(result).toEqual({ result: 1, msg: '该分类合同不支持关联发票' });
    });

    test('收入合同绑定进项发票被拦截(方向不匹配)', async () => {
        repo('Contract').findOne.mockResolvedValue(incomeContract);
        repo('Invoice').find.mockResolvedValue([{ invoice_id: 'inv2', invoice_direction: 1 }]);

        const result = await contractService.bindInvoices({
            user_id: 'u1',
            contract_id: 'c1',
            invoice_ids: ['inv2'],
        });

        expect(result).toEqual({ result: 1, msg: '收入类合同只能关联销项发票' });
    });

    test('已被其他合同绑定的发票被拦截(同一发票至多归属一个合同)', async () => {
        repo('Contract').findOne.mockResolvedValue(incomeContract);
        repo('Contract').find.mockResolvedValue([{ contract_id: 'c2', invoice_ids: ['inv2'] }]);
        repo('Invoice').find.mockResolvedValue([{ invoice_id: 'inv2', invoice_direction: 2 }]);

        const result = await contractService.bindInvoices({
            user_id: 'u1',
            contract_id: 'c1',
            invoice_ids: ['inv2'],
        });

        expect(result).toEqual({ result: 1, msg: '部分发票已被其他合同绑定' });
        expect(repo('Contract').update).not.toHaveBeenCalled();
    });

    test('本合同自身已绑定的发票不触发占用冲突(幂等追加)', async () => {
        repo('Contract').findOne.mockResolvedValue(incomeContract);
        repo('Contract').find.mockResolvedValue([{ contract_id: 'c1', invoice_ids: ['inv1'] }]);
        repo('Invoice').find.mockResolvedValue([{ invoice_id: 'inv1', invoice_direction: 2 }]);

        const result = await contractService.bindInvoices({
            user_id: 'u1',
            contract_id: 'c1',
            invoice_ids: ['inv1'],
        });

        expect(result).toEqual({ result: 0, msg: '所选发票均已绑定' });
    });

    test('发票不存在或已停用返回错误', async () => {
        repo('Contract').findOne.mockResolvedValue(incomeContract);
        repo('Invoice').find.mockResolvedValue([]);

        const result = await contractService.bindInvoices({
            user_id: 'u1',
            contract_id: 'c1',
            invoice_ids: ['invX'],
        });

        expect(result).toEqual({ result: 1, msg: '部分发票不存在或已停用' });
    });

    test('绑定成功合并既有数组且去重', async () => {
        repo('Contract').findOne.mockResolvedValue(incomeContract);
        repo('Invoice').find.mockResolvedValue([{ invoice_id: 'inv2', invoice_direction: 2 }]);

        const result = await contractService.bindInvoices({
            user_id: 'u1',
            contract_id: 'c1',
            invoice_ids: ['inv2'],
        });

        expect(result).toEqual({ result: 0, msg: '绑定成功' });
        expect(repo('Contract').update).toHaveBeenCalledWith(
            { contract_id: 'c1' },
            { invoice_ids: ['inv1', 'inv2'], update_time: expect.any(Date) }
        );
    });

    test('全部已绑定时幂等提示,不触发更新', async () => {
        repo('Contract').findOne.mockResolvedValue(incomeContract);
        repo('Invoice').find.mockResolvedValue([{ invoice_id: 'inv1', invoice_direction: 2 }]);

        const result = await contractService.bindInvoices({
            user_id: 'u1',
            contract_id: 'c1',
            invoice_ids: ['inv1'],
        });

        expect(result).toEqual({ result: 0, msg: '所选发票均已绑定' });
        expect(repo('Contract').update).not.toHaveBeenCalled();
    });
});

// ==================== unbindInvoices(解绑发票) ====================

describe('ContractService.unbindInvoices', () => {
    test('解绑成功移除指定发票', async () => {
        repo('Contract').findOne.mockResolvedValue(incomeContract);

        const result = await contractService.unbindInvoices({
            user_id: 'u1',
            contract_id: 'c1',
            invoice_ids: ['inv1'],
        });

        expect(result).toEqual({ result: 0, msg: '解绑成功' });
        expect(repo('Contract').update).toHaveBeenCalledWith(
            { contract_id: 'c1' },
            { invoice_ids: null, update_time: expect.any(Date) }
        );
    });

    test('解绑后剩余发票保留', async () => {
        repo('Contract').findOne.mockResolvedValue({
            ...incomeContract,
            invoice_ids: ['inv1', 'inv2'],
        });

        const result = await contractService.unbindInvoices({
            user_id: 'u1',
            contract_id: 'c1',
            invoice_ids: ['inv2'],
        });

        expect(result.result).toBe(0);
        expect(repo('Contract').update).toHaveBeenCalledWith(
            { contract_id: 'c1' },
            { invoice_ids: ['inv1'], update_time: expect.any(Date) }
        );
    });

    test('未绑定的发票幂等提示,不触发更新', async () => {
        repo('Contract').findOne.mockResolvedValue(incomeContract);

        const result = await contractService.unbindInvoices({
            user_id: 'u1',
            contract_id: 'c1',
            invoice_ids: ['invX'],
        });

        expect(result).toEqual({ result: 0, msg: '所选发票均未绑定' });
        expect(repo('Contract').update).not.toHaveBeenCalled();
    });
});

// ==================== listUnboundInvoices(未绑定发票列表) ====================

describe('ContractService.listUnboundInvoices', () => {
    test('人力/资产/其他分类不支持关联发票', async () => {
        const result = await contractService.listUnboundInvoices({
            pageIndex: 1,
            pageSize: 10,
            category: 3,
        });

        expect(result).toEqual({ result: 1, msg: '该分类合同不支持关联发票' });
    });

    test('收入分类查销项方向且排除已被合同绑定的发票,按页返回', async () => {
        const result = await contractService.listUnboundInvoices({
            pageIndex: 2,
            pageSize: 10,
            category: 1,
        });

        expect(result.result).toBe(0);
        expect(mockQueryBuilder.where).toHaveBeenCalledWith(
            'inv.status = :status AND inv.invoice_direction = :direction',
            { status: 1, direction: 2 }
        );
        expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(expect.stringContaining('NOT IN'), {
            contractStatus: 1,
        });
        expect(mockQueryBuilder.getCount).toHaveBeenCalled();
        expect(mockQueryBuilder.limit).toHaveBeenCalledWith(10);
        expect(mockQueryBuilder.offset).toHaveBeenCalledWith(10);
        expect(mockQueryBuilder.orderBy).toHaveBeenCalledWith('inv.create_time', 'DESC');
    });

    test('支出分类查进项方向', async () => {
        await contractService.listUnboundInvoices({
            pageIndex: 1,
            pageSize: 10,
            category: 2,
        });

        expect(mockQueryBuilder.where).toHaveBeenCalledWith(
            'inv.status = :status AND inv.invoice_direction = :direction',
            { status: 1, direction: 1 }
        );
    });

    test('关键字对发票号码/销售方/购买方模糊匹配', async () => {
        await contractService.listUnboundInvoices({
            pageIndex: 1,
            pageSize: 10,
            category: 1,
            keyword: '明阳',
        });

        expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
            expect.stringContaining('inv.invoice_number LIKE'),
            { keyword: '%明阳%' }
        );
    });
});
