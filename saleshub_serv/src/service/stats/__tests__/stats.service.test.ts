import { DashboardStatsService } from '../stats.service';
import { DashboardStatsDto } from '../../../dto/stats.dto';

// ==================== Mock 基础设施 ====================

/** 单个 QueryBuilder 的配置:聚合方法返回值/异常,按创建顺序预先编排 */
interface BuilderSpec {
    rawMany?: unknown;
    rawOne?: unknown;
    rawManyError?: Error;
    rawOneError?: Error;
}

/** 链式 QueryBuilder mock:select/where/groupBy 等返回自身,聚合方法按用例配置 */
function makeQueryBuilder(spec: BuilderSpec = {}) {
    const whereCalls: Array<[unknown, unknown]> = [];
    const andWhereCalls: Array<[unknown, unknown]> = [];
    const qb = {
        select: jest.fn(),
        where: jest.fn(),
        andWhere: jest.fn(),
        groupBy: jest.fn(),
        addGroupBy: jest.fn(),
        getRawMany: jest.fn(),
        getRawOne: jest.fn(),
    };
    for (const chainMethod of [qb.select, qb.where, qb.groupBy, qb.addGroupBy]) {
        (chainMethod as jest.Mock).mockReturnValue(qb);
    }
    qb.where.mockImplementation((condition: unknown, params?: unknown) => {
        whereCalls.push([condition, params]);
        return qb;
    });
    qb.andWhere.mockImplementation((condition: unknown, params?: unknown) => {
        andWhereCalls.push([condition, params]);
        return qb;
    });
    qb.getRawMany.mockImplementation(async () => {
        if (spec.rawManyError) {
            throw spec.rawManyError;
        }
        return spec.rawMany ?? [];
    });
    qb.getRawOne.mockImplementation(async () => {
        if (spec.rawOneError) {
            throw spec.rawOneError;
        }
        return spec.rawOne ?? null;
    });
    return { qb, whereCalls, andWhereCalls };
}

/** 各实体仓储每次 createQueryBuilder 产出一个新 builder,按(实体,调用序)编排,规避共享实例的调用交错 */
const builderSpecs: Record<string, BuilderSpec[]> = {};
const createdBuilders: Record<string, ReturnType<typeof makeQueryBuilder>[]> = {};

// 服务模块加载时即通过 AppDataSource.getRepository 获取仓储,须在导入前完成 mock;
// builder 在查询时才创建(惰性引用,规避变量提升 TDZ)
jest.mock('../../../config/database.config', () => ({
    AppDataSource: {
        getRepository: (entity: { name: string }) => ({
            createQueryBuilder: () => {
                const entityName = entity.name;
                const index = (createdBuilders[entityName] ?? []).length;
                const builder = makeQueryBuilder(builderSpecs[entityName]?.[index] ?? {});
                (createdBuilders[entityName] ??= []).push(builder);
                return builder.qb;
            },
        }),
    },
}));

/** 编排某实体前 n 次查询的聚合返回(未编排的查询默认空结果) */
function arrange(entityName: string, specs: BuilderSpec[]): void {
    builderSpecs[entityName] = specs;
}

/** 取某实体第 index 次查询的 builder mock(0 起) */
function qbOf(entityName: string, index: number): ReturnType<typeof makeQueryBuilder> {
    const builder = createdBuilders[entityName]?.[index];
    if (!builder) {
        throw new Error(`实体 ${entityName} 第 ${index} 次查询未创建 builder`);
    }
    return builder;
}

// ==================== 被测服务 ====================

/** 被测服务实例(mock 基础设施就绪后再实例化,类字段初始化时获取仓储) */
const statsService = new DashboardStatsService();

describe('DashboardStatsService', () => {
    beforeEach(() => {
        builderSpecs.Invoice = [];
        builderSpecs.Expense = [];
        builderSpecs.SalesOrder = [];
        createdBuilders.Invoice = [];
        createdBuilders.Expense = [];
        createdBuilders.SalesOrder = [];
    });

    describe('getDashboardStats 空数据结构', () => {
        test('区间内无任何单据:各板块全零,趋势桶逐日补零', async () => {
            const result = await statsService.getDashboardStats({
                start_date: '2026-01-01',
                end_date: '2026-01-03',
            } as DashboardStatsDto);

            expect(result.result).toBe(0);
            expect(result.datas).toEqual({
                invoice: {
                    input: { count: 0, total_amount: 0 },
                    output: { count: 0, total_amount: 0 },
                    by_purpose: [],
                },
                expense: { total_amount: 0, count: 0, by_category: [] },
                income: {
                    order_amount: 0,
                    received_amount: 0,
                    unreceived_amount: 0,
                    order_count: 0,
                },
                trend: {
                    granularity: 'day',
                    buckets: ['2026-01-01', '2026-01-02', '2026-01-03'],
                    income: [0, 0, 0],
                    expense: [0, 0, 0],
                    invoice_input: [0, 0, 0],
                    invoice_output: [0, 0, 0],
                },
            });
        });
    });

    describe('getDashboardStats 汇总与拆分映射', () => {
        test('进销项/用途/分类/收入汇总按聚合行正确映射并降序排序', async () => {
            arrange('Invoice', [
                // 第1次查询:进销项汇总
                {
                    rawMany: [
                        { invoice_direction: 1, count: '2', total_amount: '300.50' },
                        { invoice_direction: 2, count: '1', total_amount: '88.00' },
                    ],
                },
                // 第2次查询:进项按用途拆分(含未分类,乱序验证排序)
                {
                    rawMany: [
                        { invoice_purpose: 2, count: '1', total_amount: '200.00' },
                        { invoice_purpose: null, count: '1', total_amount: '100.50' },
                        { invoice_purpose: 1, count: '0', total_amount: '0' },
                    ],
                },
                // 第3次查询:发票趋势(本用例不关注)
                {},
            ]);
            arrange('Expense', [
                // 第1次查询:支出合计(验证两位小数舍入)
                { rawOne: { count: '3', total_amount: '450.456' } },
                // 第2次查询:按分类拆分
                {
                    rawMany: [
                        { category: 3, count: '2', total_amount: '400.00' },
                        { category: null, count: '1', total_amount: '50.456' },
                    ],
                },
                // 第3次查询:支出趋势
                {},
            ]);
            arrange('SalesOrder', [
                // 第1次查询:收入汇总
                {
                    rawOne: {
                        order_count: '5',
                        order_amount: '1000.00',
                        received_amount: '400.00',
                    },
                },
                // 第2次查询:收入趋势
                {},
            ]);

            const result = await statsService.getDashboardStats({
                start_date: '2026-01-01',
                end_date: '2026-01-31',
            } as DashboardStatsDto);

            expect(result.result).toBe(0);
            expect(result.datas?.invoice.input).toEqual({ count: 2, total_amount: 300.5 });
            expect(result.datas?.invoice.output).toEqual({ count: 1, total_amount: 88 });
            expect(result.datas?.invoice.by_purpose).toEqual([
                { invoice_purpose: 2, count: 1, total_amount: 200 },
                { invoice_purpose: null, count: 1, total_amount: 100.5 },
                { invoice_purpose: 1, count: 0, total_amount: 0 },
            ]);
            expect(result.datas?.expense).toEqual({
                total_amount: 450.46,
                count: 3,
                by_category: [
                    { category: 3, count: 2, total_amount: 400 },
                    { category: null, count: 1, total_amount: 50.46 },
                ],
            });
            expect(result.datas?.income).toEqual({
                order_amount: 1000,
                received_amount: 400,
                unreceived_amount: 600,
                order_count: 5,
            });
        });

        test('用途/分类拆分排除状态与方向条件正确', async () => {
            arrange('Invoice', [{}, {}, {}]);
            arrange('Expense', [{}, {}, {}]);
            arrange('SalesOrder', [{}, {}]);

            await statsService.getDashboardStats({
                start_date: '2026-01-01',
                end_date: '2026-01-31',
            } as DashboardStatsDto);

            // 三类单据的基础状态条件
            expect(qbOf('Invoice', 0).whereCalls).toContainEqual([
                'invoice.status = :status',
                { status: 1 },
            ]);
            expect(qbOf('Expense', 0).whereCalls).toContainEqual([
                'expense.status = :status',
                { status: 1 },
            ]);
            expect(qbOf('SalesOrder', 0).whereCalls).toContainEqual([
                'order.status = :status',
                { status: 1 },
            ]);
            // 订单排除已取消
            expect(qbOf('SalesOrder', 0).andWhereCalls).toContainEqual([
                'order.order_status != :cancelledStatus',
                { cancelledStatus: 4 },
            ]);
            // 用途拆分仅统计进项
            expect(qbOf('Invoice', 1).andWhereCalls).toContainEqual([
                'invoice.invoice_direction = :direction',
                { direction: 1 },
            ]);
        });

        test('日期区间含起止当天:止日期与次日零点比较', async () => {
            arrange('Invoice', [{}, {}, {}]);
            arrange('Expense', [{}, {}, {}]);
            arrange('SalesOrder', [{}, {}]);

            await statsService.getDashboardStats({
                start_date: '2026-01-01',
                end_date: '2026-01-31',
            } as DashboardStatsDto);

            expect(qbOf('Invoice', 0).andWhereCalls).toEqual([
                [
                    "invoice.invoice_date >= to_date(:statsStartDate, 'YYYY-MM-DD')",
                    { statsStartDate: '2026-01-01' },
                ],
                [
                    "invoice.invoice_date < to_date(:statsEndDate, 'YYYY-MM-DD')",
                    { statsEndDate: '2026-02-01' },
                ],
            ]);
            expect(qbOf('Expense', 0).andWhereCalls).toEqual([
                [
                    "expense.expense_date >= to_date(:statsStartDate, 'YYYY-MM-DD')",
                    { statsStartDate: '2026-01-01' },
                ],
                [
                    "expense.expense_date < to_date(:statsEndDate, 'YYYY-MM-DD')",
                    { statsEndDate: '2026-02-01' },
                ],
            ]);
            expect(qbOf('SalesOrder', 0).andWhereCalls).toEqual(
                expect.arrayContaining([
                    [
                        "order.create_time >= to_date(:statsStartDate, 'YYYY-MM-DD')",
                        { statsStartDate: '2026-01-01' },
                    ],
                    [
                        "order.create_time < to_date(:statsEndDate, 'YYYY-MM-DD')",
                        { statsEndDate: '2026-02-01' },
                    ],
                ])
            );
        });
    });

    describe('趋势粒度与序列映射', () => {
        test('跨度62天按天分组,发票趋势按方向分流到进项/销项序列', async () => {
            arrange('Invoice', [
                {},
                {},
                {
                    rawMany: [
                        { bucket: '2026-01-01', invoice_direction: 1, total_amount: '10.00' },
                        { bucket: '2026-01-02', invoice_direction: 2, total_amount: '20.00' },
                        { bucket: '2026-01-03', invoice_direction: 1, total_amount: '5.00' },
                    ],
                },
            ]);
            arrange('Expense', [
                {},
                {},
                { rawMany: [{ bucket: '2026-01-02', total_amount: '30.00' }] },
            ]);
            arrange('SalesOrder', [
                {},
                { rawMany: [{ bucket: '2026-01-01', total_amount: '40.00' }] },
            ]);

            // 2026-01-01 ~ 2026-03-03 共 62 天
            const result = await statsService.getDashboardStats({
                start_date: '2026-01-01',
                end_date: '2026-03-03',
            } as DashboardStatsDto);

            expect(result.datas?.trend.granularity).toBe('day');
            expect(result.datas?.trend.buckets).toHaveLength(62);
            expect(result.datas?.trend.buckets[0]).toBe('2026-01-01');
            expect(result.datas?.trend.buckets[61]).toBe('2026-03-03');
            // 进项命中 01-01 与 01-03,销项命中 01-02
            expect(result.datas?.trend.invoice_input[0]).toBe(10);
            expect(result.datas?.trend.invoice_input[2]).toBe(5);
            expect(result.datas?.trend.invoice_output[1]).toBe(20);
            expect(result.datas?.trend.expense[1]).toBe(30);
            expect(result.datas?.trend.income[0]).toBe(40);
        });

        test('跨度63天按月分组,空月补零', async () => {
            arrange('Expense', [
                {},
                {},
                { rawMany: [{ bucket: '2026-01', total_amount: '120.00' }] },
            ]);

            // 2026-01-01 ~ 2026-03-04 共 63 天,超过按天阈值
            const result = await statsService.getDashboardStats({
                start_date: '2026-01-01',
                end_date: '2026-03-04',
            } as DashboardStatsDto);

            expect(result.datas?.trend.granularity).toBe('month');
            expect(result.datas?.trend.buckets).toEqual(['2026-01', '2026-02', '2026-03']);
            expect(result.datas?.trend.expense).toEqual([120, 0, 0]);
            expect(result.datas?.trend.income).toEqual([0, 0, 0]);
            // 按月分组的 to_char 表达式与分组键一致
            expect(qbOf('Expense', 2).qb.groupBy).toHaveBeenCalledWith(
                "to_char(expense.expense_date, 'YYYY-MM')"
            );
            expect(qbOf('Invoice', 2).qb.groupBy).toHaveBeenCalledWith(
                "to_char(invoice.invoice_date, 'YYYY-MM')"
            );
            expect(qbOf('Invoice', 2).qb.addGroupBy).toHaveBeenCalledWith(
                'invoice.invoice_direction'
            );
            expect(qbOf('SalesOrder', 1).qb.groupBy).toHaveBeenCalledWith(
                "to_char(order.create_time, 'YYYY-MM')"
            );
        });
    });

    describe('异常兜底', () => {
        test('聚合查询抛错:返回 result=1 不向上抛出', async () => {
            arrange('Expense', [{ rawOneError: new Error('db down') }]);

            const result = await statsService.getDashboardStats({
                start_date: '2026-01-01',
                end_date: '2026-01-31',
            } as DashboardStatsDto);

            expect(result).toEqual({ result: 1, msg: '查询失败' });
        });
    });
});
