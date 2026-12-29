import dayjs from 'dayjs';
import ExcelJS from 'exceljs';
import {
    ListInvoiceDto,
    ExportInvoiceDto,
    InvoiceIdDto,
    TaxFileInvoiceDto,
    ReimburseInvoiceDto,
} from '../../../dto/invoice.dto';
import { generateFileUrl } from '../../../config/minio.config';
import { Expense } from '../../../entity/expense.entity';
import { SalesOrder } from '../../../entity/salesOrder.entity';
import { InvoiceService } from '../invoice.service';

// ==================== Mock 基础设施 ====================

/** 审计日志 mock,避免测试触发真实日志写入(工厂内惰性转发,规避变量提升 TDZ) */
const mockRecordOperation = jest.fn().mockResolvedValue(undefined);

jest.mock('../../log', () => ({
    recordOperation: (...args: unknown[]) => mockRecordOperation(...args),
}));

// p-limit 为 ESM 包,jest(CJS)无法直接解析;原始文件并发下载不在本套覆盖范围,桩化即可
jest.mock('p-limit', () => ({
    __esModule: true,
    default: () => (fn: () => unknown) => fn(),
}));

/** NOT EXISTS 子查询用的子 QueryBuilder mock:subQuery().select()...getQuery() 链式 */
function makeSubQueryBuilder() {
    const sub: Record<string, jest.Mock> = {
        select: jest.fn(),
        from: jest.fn(),
        where: jest.fn(),
        andWhere: jest.fn(),
        getQuery: jest.fn(() => 'SUB_SQL'),
    };
    // 子查询回调内可继续嵌套 subQuery,返回自身
    sub.subQuery = jest.fn(() => sub);
    for (const m of [sub.select, sub.from, sub.where, sub.andWhere]) {
        m.mockReturnValue(sub);
    }
    return sub;
}

/** 链式 QueryBuilder mock:select/leftJoin/where 等返回自身,聚合方法按用例配置 */
const mockQueryBuilder = {
    select: jest.fn(),
    leftJoin: jest.fn(),
    where: jest.fn(),
    andWhere: jest.fn(),
    subQuery: jest.fn(() => makeSubQueryBuilder()),
    orderBy: jest.fn(),
    addOrderBy: jest.fn(),
    limit: jest.fn(),
    offset: jest.fn(),
    getCount: jest.fn(),
    getRawMany: jest.fn(),
    getRawOne: jest.fn(),
};

/** andWhere 收到的条件记录(区分字符串条件与子查询回调,供 NOT EXISTS 断言) */
let andWhereCalls: Array<[unknown, unknown]> = [];

/** 各实体仓储 mock,按实体类名路由 */
const mockRepos = new Map<string, Record<string, jest.Mock>>();

function getMockRepo(entityName: string): Record<string, jest.Mock> {
    if (!mockRepos.has(entityName)) {
        mockRepos.set(entityName, {
            findOne: jest.fn(),
            find: jest.fn(),
            update: jest.fn(),
            save: jest.fn(),
            // 仅发票仓储真正使用 QueryBuilder,其余实体给出同款实现保持路由简单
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
const invoiceService = new InvoiceService();

describe('InvoiceService', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        andWhereCalls = [];
        // 链式方法默认返回自身,聚合方法给出默认空结果
        for (const chainMethod of [
            mockQueryBuilder.select,
            mockQueryBuilder.leftJoin,
            mockQueryBuilder.where,
            mockQueryBuilder.orderBy,
            mockQueryBuilder.addOrderBy,
            mockQueryBuilder.limit,
            mockQueryBuilder.offset,
        ]) {
            (chainMethod as jest.Mock).mockReturnValue(mockQueryBuilder);
        }
        mockQueryBuilder.andWhere.mockImplementation((condition: unknown, params?: unknown) => {
            andWhereCalls.push([condition, params]);
            return mockQueryBuilder;
        });
        mockQueryBuilder.getCount.mockResolvedValue(0);
        mockQueryBuilder.getRawMany.mockResolvedValue([]);
        mockQueryBuilder.getRawOne.mockResolvedValue(null);
        // 仓储方法默认值:findOne 查不到、find 返回空,避免用例遗漏 mock 时崩溃
        for (const r of mockRepos.values()) {
            r.findOne.mockResolvedValue(null);
            r.find.mockResolvedValue([]);
        }
    });

    describe('list', () => {
        test('仅分页:不追加任何筛选条件,分页与排序参数正确', async () => {
            const dto = { pageIndex: 1, pageSize: 10 } as ListInvoiceDto;
            mockQueryBuilder.getCount.mockResolvedValue(2);
            mockQueryBuilder.getRawMany.mockResolvedValue([{ invoice_id: 'a' }]);

            const result = await invoiceService.list(dto);

            expect(mockQueryBuilder.where).toHaveBeenCalledWith('invoice.status = :status', {
                status: 1,
            });
            expect(mockQueryBuilder.andWhere).not.toHaveBeenCalled();
            expect(mockQueryBuilder.limit).toHaveBeenCalledWith(10);
            expect(mockQueryBuilder.offset).toHaveBeenCalledWith(0);
            expect(mockQueryBuilder.orderBy).toHaveBeenCalledWith('invoice.invoice_date', 'DESC');
            expect(mockQueryBuilder.addOrderBy).toHaveBeenCalledWith('invoice.create_time', 'DESC');
            expect(result).toEqual({
                result: 0,
                msg: 'success',
                datas: { total: 2, items: [{ invoice_id: 'a' }] },
            });
        });

        test('分页计算:第3页每页10条,offset 为 20', async () => {
            const dto = { pageIndex: 3, pageSize: 10 } as ListInvoiceDto;

            await invoiceService.list(dto);

            expect(mockQueryBuilder.offset).toHaveBeenCalledWith(20);
        });

        test('全部筛选条件:方向/金额/性质/用途/日期区间/关键字 均正确拼装', async () => {
            const dto = {
                pageIndex: 1,
                pageSize: 10,
                invoice_direction: 1,
                total_amount: 478,
                invoice_nature: 1,
                invoice_purpose: 2,
                start_date: '2026-01-01',
                end_date: '2026-01-31',
                keyword: '沃尔玛',
                tag: '办公用品',
            } as ListInvoiceDto;

            await invoiceService.list(dto);

            // andWhere 共追加 8 个条件,逐一断言参数
            expect(mockQueryBuilder.andWhere).toHaveBeenCalledTimes(8);
            expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
                'invoice.invoice_direction = :invoiceDirection',
                { invoiceDirection: 1 }
            );
            // 价税合计精确匹配
            expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
                'invoice.total_amount = :totalAmount',
                { totalAmount: 478 }
            );
            expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
                'invoice.invoice_nature = :invoiceNature',
                { invoiceNature: 1 }
            );
            expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
                'invoice.invoice_purpose = :invoicePurpose',
                { invoicePurpose: 2 }
            );
            expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
                "invoice.invoice_date >= to_date(:startDate, 'YYYY-MM-DD')",
                { startDate: '2026-01-01' }
            );
            // 结束日期含当天:与次日零点比较
            expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
                "invoice.invoice_date < to_date(:endDate, 'YYYY-MM-DD')",
                { endDate: dayjs('2026-01-31').add(1, 'day').format('YYYY-MM-DD') }
            );
            expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
                '(invoice.invoice_number LIKE :keyword ' +
                    'OR invoice.seller_name LIKE :keyword ' +
                    'OR invoice.buyer_name LIKE :keyword)',
                { keyword: '%沃尔玛%' }
            );
            expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith('invoice.tag LIKE :tag', {
                tag: '%办公用品%',
            });
        });

        test('查询异常:返回 result=1 查询失败', async () => {
            mockQueryBuilder.getCount.mockRejectedValue(new Error('db down'));

            const result = await invoiceService.list({
                pageIndex: 1,
                pageSize: 10,
            } as ListInvoiceDto);

            expect(result.result).toBe(1);
            expect(result.msg).toBe('查询失败');
            expect(result.datas).toBeUndefined();
        });
    });

    describe('exportExcel(按列表条件导出Excel)', () => {
        test('多明细发票按明细展开为多行且票面字段列纵向合并;无明细发票单行明细列为空', async () => {
            mockQueryBuilder.getRawMany.mockResolvedValue([
                {
                    invoice_id: 'inv1',
                    invoice_number: 'N1',
                    invoice_date: '2026-07-27',
                    sub_type: 'VatElectronicInvoiceFull',
                    sub_type_desc: '全电发票',
                    invoice_direction: 1,
                    invoice_nature: 1,
                    invoice_purpose: 2,
                    seller_name: '漳平市国振贸易有限公司',
                    seller_tax_id: '91350881MA8UFTP25E',
                    buyer_name: '深圳公司',
                    buyer_tax_id: '91440300MAERTR8N8K',
                    issuer: '刘兴童',
                    remark: '第一批采购',
                    pretax_amount: '48.51',
                    tax_amount: '0.49',
                    total_amount: '49.00',
                    is_tax_filed: 1,
                    is_reimbursed: 2,
                    is_corporate: 2,
                    user_name: '张三',
                    create_time: '2026-07-27 10:00:00',
                    items: [
                        {
                            Name: '*印刷品*贴纸',
                            Specification: '',
                            Unit: '张',
                            Quantity: '1',
                            Total: '48.51',
                            TaxRate: '1%',
                            Tax: '0.49',
                        },
                        { Name: '纸箱', Unit: '个', Quantity: '2', Total: '10.00', Tax: '0.10' },
                    ],
                },
                {
                    invoice_id: 'inv2',
                    invoice_number: 'N2',
                    invoice_date: '2026-08-01',
                    sub_type: 'VatSpecialInvoice',
                    sub_type_desc: null,
                    invoice_direction: 2,
                    invoice_nature: null,
                    invoice_purpose: null,
                    seller_name: '销项公司',
                    seller_tax_id: null,
                    buyer_name: '客户公司',
                    buyer_tax_id: null,
                    issuer: null,
                    remark: null,
                    pretax_amount: '100.00',
                    tax_amount: '6.00',
                    total_amount: '106.00',
                    is_tax_filed: 2,
                    is_reimbursed: 1,
                    is_corporate: 1,
                    user_name: null,
                    create_time: '2026-08-02 09:00:00',
                    items: null,
                },
            ]);

            const result = await invoiceService.exportExcel({} as ExportInvoiceDto);

            expect(result.result).toBe(0);
            expect(result.file?.filename).toMatch(/^发票列表导出_\d{14}\.xlsx$/);

            // 读回工作簿校验:表头 + inv1两条明细 + inv2单行 = 4行
            const readWorkbook = new ExcelJS.Workbook();
            // exceljs 的 Buffer 类型声明为 ArrayBuffer 扩展,与 Node Buffer 不兼容,此处仅作类型断言
            await readWorkbook.xlsx.load(result.file!.buffer as unknown as ArrayBuffer);
            const sheet = readWorkbook.getWorksheet('发票列表');
            expect(sheet?.getCell('A1').value).toBe('发票号码');
            expect(sheet?.actualRowCount).toBe(4);

            // inv1 两条明细:票面前20列(A~T)纵向合并,共20个合并区域
            const merges = sheet?.model.merges ?? [];
            expect(merges).toContain('A2:A3');
            expect(merges).toContain('T2:T3');
            expect(merges).toHaveLength(20);

            // 票面字段取首行值,明细列逐行填写;数值型字符串转数字,税率保持文本
            expect(sheet?.getCell('A2').value).toBe('N1');
            expect(sheet?.getCell('D2').value).toBe('进项');
            expect(sheet?.getCell('E2').value).toBe('实开');
            expect(sheet?.getCell('F2').value).toBe('差旅费');
            expect(sheet?.getCell('H2').value).toBe('91350881MA8UFTP25E');
            expect(sheet?.getCell('J2').value).toBe('91440300MAERTR8N8K');
            expect(sheet?.getCell('K2').value).toBe(48.51);
            expect(sheet?.getCell('O2').value).toBe('已报销');
            expect(sheet?.getCell('P2').value).toBe('对公转账');
            expect(sheet?.getCell('S2').value).toBe('刘兴童');
            expect(sheet?.getCell('T2').value).toBe('第一批采购');
            expect(sheet?.getCell('U2').value).toBe('*印刷品*贴纸');
            expect(sheet?.getCell('U3').value).toBe('纸箱');
            expect(sheet?.getCell('X2').value).toBe(1);
            expect(sheet?.getCell('Z2').value).toBe(48.51);
            expect(sheet?.getCell('AA2').value).toBe('1%');
            expect(sheet?.getCell('AB2').value).toBe(0.49);

            // inv2 无明细:占单行不合并,明细列为空,票面字段直接展示
            expect(sheet?.getCell('A4').value).toBe('N2');
            expect(sheet?.getCell('D4').value).toBe('销项');
            expect(sheet?.getCell('C4').value).toBe('VatSpecialInvoice');
            expect(sheet?.getCell('O4').value).toBe('未报销');
            expect(sheet?.getCell('P4').value).toBe('非对公');
            expect(sheet?.getCell('U4').value).toBeNull();
        });

        test('筛选条件与列表一致且不分页,排序与列表一致', async () => {
            mockQueryBuilder.getRawMany.mockResolvedValue([]);

            await invoiceService.exportExcel({
                invoice_direction: 1,
                keyword: '沃尔玛',
            } as ExportInvoiceDto);

            expect(mockQueryBuilder.where).toHaveBeenCalledWith('invoice.status = :status', {
                status: 1,
            });
            expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
                'invoice.invoice_direction = :invoiceDirection',
                { invoiceDirection: 1 }
            );
            expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
                '(invoice.invoice_number LIKE :keyword ' +
                    'OR invoice.seller_name LIKE :keyword ' +
                    'OR invoice.buyer_name LIKE :keyword)',
                { keyword: '%沃尔玛%' }
            );
            expect(mockQueryBuilder.limit).not.toHaveBeenCalled();
            expect(mockQueryBuilder.offset).not.toHaveBeenCalled();
            expect(mockQueryBuilder.orderBy).toHaveBeenCalledWith('invoice.invoice_date', 'DESC');
            expect(mockQueryBuilder.addOrderBy).toHaveBeenCalledWith('invoice.create_time', 'DESC');
        });

        test('查询异常:返回 result=1 导出失败', async () => {
            mockQueryBuilder.getRawMany.mockRejectedValue(new Error('db down'));

            const result = await invoiceService.exportExcel({} as ExportInvoiceDto);

            expect(result).toEqual({ result: 1, msg: '导出失败' });
        });
    });

    describe('listUnbound(未绑定支出费用单的进项发票)', () => {
        test('只查正常状态实开进项发票,并排除已被费用单关联的发票', async () => {
            mockQueryBuilder.getRawMany.mockResolvedValue([{ invoice_id: 'a' }]);

            const result = await invoiceService.listUnbound();

            expect(mockQueryBuilder.where).toHaveBeenCalledWith('invoice.status = :status', {
                status: 1,
            });
            const conditions = andWhereCalls.map(([condition]) => String(condition));
            expect(conditions).toContain('invoice.invoice_nature = :invoiceNature');
            // 仅进项发票可供支出费用关联(销项发票走销售订单关联)
            expect(conditions).toContain('invoice.invoice_direction = :invoiceDirection');
            expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
                'invoice.invoice_direction = :invoiceDirection',
                { invoiceDirection: 1 }
            );
            // NOT EXISTS 子查询基于支出费用单表
            const subQueryCallback = andWhereCalls.find(
                ([condition]) => typeof condition === 'function'
            )?.[0] as (qb: unknown) => string;
            const sub = makeSubQueryBuilder();
            const sql = subQueryCallback(sub);
            expect(sub.from).toHaveBeenCalledWith(Expense, 'expense');
            expect(sql).toContain('NOT EXISTS');
            expect(result.datas?.items).toEqual([{ invoice_id: 'a' }]);
        });
    });

    describe('listUnboundOrder(未绑定销售订单的销项发票)', () => {
        test('只查正常状态销项发票,并排除已被订单关联的发票', async () => {
            mockQueryBuilder.getRawMany.mockResolvedValue([{ invoice_id: 'b' }]);

            const result = await invoiceService.listUnboundOrder();

            expect(mockQueryBuilder.where).toHaveBeenCalledWith('invoice.status = :status', {
                status: 1,
            });
            const conditions = andWhereCalls.map(([condition]) => String(condition));
            // 仅销项发票可供销售订单关联
            expect(conditions).toContain('invoice.invoice_direction = :invoiceDirection');
            expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
                'invoice.invoice_direction = :invoiceDirection',
                { invoiceDirection: 2 }
            );
            // NOT EXISTS 子查询基于销售订单表
            const subQueryCallback = andWhereCalls.find(
                ([condition]) => typeof condition === 'function'
            )?.[0] as (qb: unknown) => string;
            const sub = makeSubQueryBuilder();
            const sql = subQueryCallback(sub);
            expect(sub.from).toHaveBeenCalledWith(SalesOrder, 'order');
            expect(sql).toContain('NOT EXISTS');
            expect(result.datas?.items).toEqual([{ invoice_id: 'b' }]);
        });
    });

    describe('detail', () => {
        test('发票存在:返回详情并生成原始文件地址,object_name 不下发', async () => {
            const row = {
                invoice_id: 'inv1',
                invoice_number: '26352000001781090461',
                items: [{ ItemName: '办公用品' }],
                file_object_name: 'invoice/2026/abc.pdf',
            };
            mockQueryBuilder.getRawOne.mockResolvedValue(row);
            const dto: InvoiceIdDto = { invoice_id: 'inv1' };

            const result = await invoiceService.detail(dto);

            expect(mockQueryBuilder.where).toHaveBeenCalledWith(
                'invoice.invoice_id = :invoiceId AND invoice.status = :status',
                { invoiceId: 'inv1', status: 1 }
            );
            expect(result.result).toBe(0);
            expect(result.datas?.invoice_id).toBe('inv1');
            expect(result.datas?.items).toEqual([{ ItemName: '办公用品' }]);
            expect(result.datas?.file_url).toBe(generateFileUrl('invoice/2026/abc.pdf'));
            // 中间字段 file_object_name 不应出现在响应中
            expect(
                (result.datas as unknown as Record<string, unknown>)['file_object_name']
            ).toBeUndefined();
        });

        test('原始文件缺失:file_url 为空字符串', async () => {
            mockQueryBuilder.getRawOne.mockResolvedValue({
                invoice_id: 'inv1',
                file_object_name: null,
            });

            const result = await invoiceService.detail({ invoice_id: 'inv1' });

            expect(result.datas?.file_url).toBe('');
        });

        test('发票不存在或已作废:返回 result=1 发票不存在', async () => {
            mockQueryBuilder.getRawOne.mockResolvedValue(null);

            const result = await invoiceService.detail({ invoice_id: 'not-exist' });

            expect(result).toEqual({ result: 1, msg: '发票不存在' });
        });
    });

    describe('taxFile(报税仅限进项发票)', () => {
        const dto: TaxFileInvoiceDto = {
            invoice_ids: ['inv1', 'inv2'],
            is_tax_filed: 2,
            user_id: 'u1',
        };

        test('校验与更新条件均限定进项发票,销项发票不满足条件', async () => {
            repo('Invoice').find.mockResolvedValue([
                { invoice_id: 'inv1', invoice_number: 'N1' },
                { invoice_id: 'inv2', invoice_number: 'N2' },
            ]);
            repo('Invoice').update.mockResolvedValue({ affected: 2 });

            await invoiceService.taxFile(dto);

            const expectedWhere = {
                invoice_id: expect.anything(),
                status: 1,
                invoice_direction: 1,
                is_tax_filed: 1,
            };
            expect(repo('Invoice').find).toHaveBeenCalledWith({
                where: expectedWhere,
                select: ['invoice_id', 'invoice_number'],
            });
            expect(repo('Invoice').update).toHaveBeenCalledWith(
                expectedWhere,
                expect.objectContaining({ is_tax_filed: 2 })
            );
        });

        test('勾选含销项发票:整批拒绝且不做任何更新', async () => {
            // 销项发票不满足 invoice_direction=1,find 查不到即视为无效
            repo('Invoice').find.mockResolvedValue([{ invoice_id: 'inv1', invoice_number: 'N1' }]);

            const result = await invoiceService.taxFile(dto);

            expect(result.result).toBe(1);
            expect(result.msg).toContain('不符合报税条件');
            expect(repo('Invoice').update).not.toHaveBeenCalled();
        });
    });

    describe('reimburse(报销仅限进项发票)', () => {
        const dto: ReimburseInvoiceDto = {
            invoice_ids: ['inv1'],
            is_reimbursed: 2,
            user_id: 'u1',
        };

        test('校验与更新条件均限定进项发票,正常报销写入操作人与时间', async () => {
            // 第一次 find 为对公转账预检(无对公发票放行),第二次为报销条件校验
            repo('Invoice')
                .find.mockResolvedValueOnce([])
                .mockResolvedValue([{ invoice_id: 'inv1', invoice_number: 'N1' }]);
            repo('Invoice').update.mockResolvedValue({ affected: 1 });

            const result = await invoiceService.reimburse(dto);

            // 对公预检:只查对公转账发票,查到即整批拒绝
            expect(repo('Invoice').find).toHaveBeenCalledWith({
                where: { invoice_id: expect.anything(), status: 1, is_corporate: 2 },
                select: ['invoice_number'],
            });
            const expectedFindWhere = {
                invoice_id: expect.anything(),
                status: 1,
                invoice_direction: 1,
                is_reimbursed: 1,
            };
            expect(repo('Invoice').find).toHaveBeenCalledWith({
                where: expectedFindWhere,
                select: ['invoice_id', 'invoice_number'],
            });
            // 更新条件额外限定非对公,兜底过滤校验后被并发标记为对公的数据
            expect(repo('Invoice').update).toHaveBeenCalledWith(
                { ...expectedFindWhere, is_corporate: 1 },
                expect.objectContaining({ is_reimbursed: 2 })
            );
            expect(result.result).toBe(0);
        });

        test('勾选含对公转账发票:报销整批拒绝且不做任何更新', async () => {
            // 对公预检查到对公发票,直接拒绝
            repo('Invoice').find.mockResolvedValue([{ invoice_id: 'inv1', invoice_number: 'N1' }]);

            const result = await invoiceService.reimburse(dto);

            expect(result.result).toBe(1);
            expect(result.msg).toContain('对公转账发票无需报销');
            expect(repo('Invoice').update).not.toHaveBeenCalled();
        });
    });

    describe('delete(销项发票被订单关联时不允许删除)', () => {
        const invoice = {
            invoice_id: 'inv1',
            invoice_number: 'N1',
            total_amount: '100.00',
            seller_name: '销售方',
            status: 1,
        };

        test('已被支出费用单关联:拒绝删除并提示费用单编号', async () => {
            repo('Invoice').findOne.mockResolvedValue(invoice);
            repo('Expense').findOne.mockResolvedValue({ expense_no: 'ZC000001' });

            const result = await invoiceService.delete({ invoice_id: 'inv1' });

            expect(result.result).toBe(1);
            expect(result.msg).toContain('ZC000001');
            expect(repo('Invoice').update).not.toHaveBeenCalled();
        });

        test('已被销售订单关联:拒绝删除并提示订单编号', async () => {
            repo('Invoice').findOne.mockResolvedValue(invoice);
            repo('Expense').findOne.mockResolvedValue(null);
            repo('SalesOrder').findOne.mockResolvedValue({ order_no: 'XS000002' });

            const result = await invoiceService.delete({ invoice_id: 'inv1' });

            expect(result.result).toBe(1);
            expect(result.msg).toContain('XS000002');
            expect(repo('Invoice').update).not.toHaveBeenCalled();
        });

        test('无关联占用:软删除成功(status 置为2)', async () => {
            repo('Invoice').findOne.mockResolvedValue(invoice);
            repo('Expense').findOne.mockResolvedValue(null);
            repo('SalesOrder').findOne.mockResolvedValue(null);

            const result = await invoiceService.delete({ invoice_id: 'inv1' });

            expect(result).toEqual({ result: 0, msg: 'success' });
            expect(repo('Invoice').update).toHaveBeenCalledWith(
                { invoice_id: 'inv1' },
                expect.objectContaining({ status: 2 })
            );
            expect(mockRecordOperation).toHaveBeenCalled();
        });
    });
});
