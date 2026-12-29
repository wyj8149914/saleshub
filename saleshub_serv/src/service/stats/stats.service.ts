import dayjs from 'dayjs';
import { SelectQueryBuilder } from 'typeorm';
import { AppDataSource } from '../../config/database.config';
import { Expense } from '../../entity/expense.entity';
import { Invoice } from '../../entity/invoice.entity';
import { SalesOrder } from '../../entity/salesOrder.entity';
import { DashboardStatsDto } from '../../dto/stats.dto';
import { getLogger } from '../../utils/logger.util';
import { CommonStatus } from '../../interfaces/common.enum';
import { InvoiceDirection } from '../../interfaces/invoice.enum';
import { OrderStatus } from '../../interfaces/salesOrder.enum';

/** 趋势按天分组的最长跨度(含首尾共 62 天,约 2 个月;超过则按月分组) */
const TREND_DAY_MAX_SPAN = 62;

/** 数量与金额汇总(看板卡片通用结构) */
interface CountAmountSummary {
    /** 单据数量 */
    count: number;
    /** 金额合计(元) */
    total_amount: number;
}

/** 进项发票按用途拆分行(用途为 null 表示未分类) */
interface PurposeBreakdownItem {
    invoice_purpose: number | null;
    count: number;
    total_amount: number;
}

/** 支出按费用分类拆分行(分类为 null 表示未分类) */
interface CategoryBreakdownItem {
    category: number | null;
    count: number;
    total_amount: number;
}

/** 看板趋势数据(各序列与 buckets 一一对应,无数据桶为 0) */
interface DashboardTrend {
    /** 分组粒度:day-按天,month-按月 */
    granularity: 'day' | 'month';
    /** 分组桶标识序列(按天 YYYY-MM-DD / 按月 YYYY-MM) */
    buckets: string[];
    /** 收入趋势(订单金额) */
    income: number[];
    /** 支出趋势(费用单金额) */
    expense: number[];
    /** 进项发票趋势(价税合计) */
    invoice_input: number[];
    /** 销项发票趋势(价税合计) */
    invoice_output: number[];
}

/** 数据看板统计数据 */
interface DashboardStatsData {
    /** 发票板块:进销项汇总 + 进项按用途拆分 */
    invoice: {
        input: CountAmountSummary;
        output: CountAmountSummary;
        by_purpose: PurposeBreakdownItem[];
    };
    /** 支出板块:合计 + 按费用分类拆分 */
    expense: {
        total_amount: number;
        count: number;
        by_category: CategoryBreakdownItem[];
    };
    /** 收入板块:订单金额/已收款/未收款 + 订单数量 */
    income: {
        order_amount: number;
        received_amount: number;
        unreceived_amount: number;
        order_count: number;
    };
    /** 趋势板块 */
    trend: DashboardTrend;
}

/** 看板统计响应 */
interface DashboardStatsResult {
    result: number;
    msg: string;
    datas?: DashboardStatsData;
}

/**
 * 数据看板统计服务
 *
 * 单方法聚合发票(进销项+进项用途拆分)、支出费用单(合计+分类拆分)、
 * 销售订单(金额/收款)与四条时间趋势序列,实时查询不缓存:
 * - 发票:正常状态,按开票日期归期,金额取价税合计
 * - 支出:正常状态,按支出日期归期,金额取单头金额
 * - 订单:正常状态且非已取消,按创建时间归期
 * - 趋势:跨度不超过约 2 个月按天分组,更长按月分组,空桶补零
 */
export class DashboardStatsService {
    private invoiceRepository = AppDataSource.getRepository(Invoice);
    private expenseRepository = AppDataSource.getRepository(Expense);
    private orderRepository = AppDataSource.getRepository(SalesOrder);
    private logger = getLogger('SALESHUB_SERV');

    /**
     * 查询数据看板统计(GET /stats/dashboard)
     *
     * @param dto 统计区间(起止日期均含当天)
     */
    async getDashboardStats(dto: DashboardStatsDto): Promise<DashboardStatsResult> {
        try {
            const granularity = this.resolveGranularity(dto.start_date, dto.end_date);
            const [
                invoiceSummary,
                purposeItems,
                expenseSummary,
                categoryItems,
                incomeSummary,
                trend,
            ] = await Promise.all([
                this.summarizeInvoices(dto),
                this.breakdownInvoicePurpose(dto),
                this.summarizeExpense(dto),
                this.breakdownExpenseCategory(dto),
                this.summarizeIncome(dto),
                this.buildTrend(dto, granularity),
            ]);

            return {
                result: 0,
                msg: 'success',
                datas: {
                    invoice: {
                        input: invoiceSummary.input,
                        output: invoiceSummary.output,
                        by_purpose: purposeItems,
                    },
                    expense: {
                        total_amount: expenseSummary.total_amount,
                        count: expenseSummary.count,
                        by_category: categoryItems,
                    },
                    income: {
                        order_amount: incomeSummary.order_amount,
                        received_amount: incomeSummary.received_amount,
                        unreceived_amount:
                            Math.round(
                                (incomeSummary.order_amount - incomeSummary.received_amount) * 100
                            ) / 100,
                        order_count: incomeSummary.order_count,
                    },
                    trend,
                },
            };
        } catch (error) {
            this.logger.error('查询数据看板统计失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    /**
     * 发票板块汇总:按进销项方向分组统计金额合计与张数
     *
     * @param dto 统计区间
     */
    private async summarizeInvoices(
        dto: DashboardStatsDto
    ): Promise<{ input: CountAmountSummary; output: CountAmountSummary }> {
        const queryBuilder = this.invoiceRepository
            .createQueryBuilder('invoice')
            .select([
                'invoice.invoice_direction AS invoice_direction',
                'COUNT(*) AS count',
                'COALESCE(SUM(invoice.total_amount), 0) AS total_amount',
            ])
            .where('invoice.status = :status', { status: CommonStatus.Normal })
            .groupBy('invoice.invoice_direction');
        this.applyDateRange(queryBuilder, 'invoice.invoice_date', dto);

        const rows = await queryBuilder.getRawMany<{
            invoice_direction: number;
            count: string;
            total_amount: string;
        }>();

        const summary = {
            input: { count: 0, total_amount: 0 },
            output: { count: 0, total_amount: 0 },
        };
        for (const row of rows) {
            const item = {
                count: Number(row.count),
                total_amount: this.toAmount(row.total_amount),
            };
            if (row.invoice_direction === InvoiceDirection.Input) {
                summary.input = item;
            } else if (row.invoice_direction === InvoiceDirection.Output) {
                summary.output = item;
            }
        }
        return summary;
    }

    /**
     * 进项发票按用途拆分(仅进项方向;用途为空归入未分类项),按金额降序
     *
     * @param dto 统计区间
     */
    private async breakdownInvoicePurpose(dto: DashboardStatsDto): Promise<PurposeBreakdownItem[]> {
        const queryBuilder = this.invoiceRepository
            .createQueryBuilder('invoice')
            .select([
                'invoice.invoice_purpose AS invoice_purpose',
                'COUNT(*) AS count',
                'COALESCE(SUM(invoice.total_amount), 0) AS total_amount',
            ])
            .where('invoice.status = :status', { status: CommonStatus.Normal })
            .andWhere('invoice.invoice_direction = :direction', {
                direction: InvoiceDirection.Input,
            })
            .groupBy('invoice.invoice_purpose');
        this.applyDateRange(queryBuilder, 'invoice.invoice_date', dto);

        const rows = await queryBuilder.getRawMany<{
            invoice_purpose: number | null;
            count: string;
            total_amount: string;
        }>();

        return rows
            .map((row) => ({
                invoice_purpose: row.invoice_purpose ?? null,
                count: Number(row.count),
                total_amount: this.toAmount(row.total_amount),
            }))
            .sort((a, b) => b.total_amount - a.total_amount);
    }

    /**
     * 支出板块合计:正常状态费用单的金额合计与单据数量
     *
     * @param dto 统计区间
     */
    private async summarizeExpense(dto: DashboardStatsDto): Promise<CountAmountSummary> {
        const queryBuilder = this.expenseRepository
            .createQueryBuilder('expense')
            .select(['COUNT(*) AS count', 'COALESCE(SUM(expense.amount), 0) AS total_amount'])
            .where('expense.status = :status', { status: CommonStatus.Normal });
        this.applyDateRange(queryBuilder, 'expense.expense_date', dto);

        const row = await queryBuilder.getRawOne<{ count: string; total_amount: string }>();
        return {
            count: Number(row?.count ?? 0),
            total_amount: this.toAmount(row?.total_amount),
        };
    }

    /**
     * 支出按费用分类拆分(分类为空归入未分类项),按金额降序
     *
     * @param dto 统计区间
     */
    private async breakdownExpenseCategory(
        dto: DashboardStatsDto
    ): Promise<CategoryBreakdownItem[]> {
        const queryBuilder = this.expenseRepository
            .createQueryBuilder('expense')
            .select([
                'expense.category AS category',
                'COUNT(*) AS count',
                'COALESCE(SUM(expense.amount), 0) AS total_amount',
            ])
            .where('expense.status = :status', { status: CommonStatus.Normal })
            .groupBy('expense.category');
        this.applyDateRange(queryBuilder, 'expense.expense_date', dto);

        const rows = await queryBuilder.getRawMany<{
            category: number | null;
            count: string;
            total_amount: string;
        }>();

        return rows
            .map((row) => ({
                category: row.category ?? null,
                count: Number(row.count),
                total_amount: this.toAmount(row.total_amount),
            }))
            .sort((a, b) => b.total_amount - a.total_amount);
    }

    /**
     * 收入板块汇总:非取消订单的订单金额/已收款合计与订单数量
     *
     * @param dto 统计区间
     */
    private async summarizeIncome(dto: DashboardStatsDto): Promise<{
        order_amount: number;
        received_amount: number;
        order_count: number;
    }> {
        const queryBuilder = this.orderRepository
            .createQueryBuilder('order')
            .select([
                'COUNT(*) AS order_count',
                'COALESCE(SUM(order.amount), 0) AS order_amount',
                'COALESCE(SUM(order.received_amount), 0) AS received_amount',
            ])
            .where('order.status = :status', { status: CommonStatus.Normal })
            .andWhere('order.order_status != :cancelledStatus', {
                cancelledStatus: OrderStatus.Cancelled,
            });
        this.applyDateRange(queryBuilder, 'order.create_time', dto);

        const row = await queryBuilder.getRawOne<{
            order_count: string;
            order_amount: string;
            received_amount: string;
        }>();
        return {
            order_count: Number(row?.order_count ?? 0),
            order_amount: this.toAmount(row?.order_amount),
            received_amount: this.toAmount(row?.received_amount),
        };
    }

    /**
     * 构建趋势数据:三条单序列查询 + 发票双序列查询,空桶补零
     *
     * @param dto 统计区间
     * @param granularity 分组粒度
     */
    private async buildTrend(
        dto: DashboardStatsDto,
        granularity: 'day' | 'month'
    ): Promise<DashboardTrend> {
        const buckets = this.buildBuckets(dto.start_date, dto.end_date, granularity);
        const format = granularity === 'day' ? 'YYYY-MM-DD' : 'YYYY-MM';
        const [invoiceRows, expenseRows, orderRows] = await Promise.all([
            this.trendInvoices(dto, format),
            this.trendExpense(dto, format),
            this.trendIncome(dto, format),
        ]);

        const income = new Array<number>(buckets.length).fill(0);
        const expense = new Array<number>(buckets.length).fill(0);
        const invoiceInput = new Array<number>(buckets.length).fill(0);
        const invoiceOutput = new Array<number>(buckets.length).fill(0);
        const bucketIndex = new Map(buckets.map((bucket, index) => [bucket, index]));

        for (const row of invoiceRows) {
            const index = bucketIndex.get(row.bucket);
            if (index === undefined) {
                continue;
            }
            if (row.invoice_direction === InvoiceDirection.Input) {
                invoiceInput[index] = this.toAmount(row.total_amount);
            } else if (row.invoice_direction === InvoiceDirection.Output) {
                invoiceOutput[index] = this.toAmount(row.total_amount);
            }
        }
        for (const row of expenseRows) {
            const index = bucketIndex.get(row.bucket);
            if (index !== undefined) {
                expense[index] = this.toAmount(row.total_amount);
            }
        }
        for (const row of orderRows) {
            const index = bucketIndex.get(row.bucket);
            if (index !== undefined) {
                income[index] = this.toAmount(row.total_amount);
            }
        }

        return {
            granularity,
            buckets,
            income,
            expense,
            invoice_input: invoiceInput,
            invoice_output: invoiceOutput,
        };
    }

    /**
     * 发票趋势原始行:按分组桶与进销项方向聚合价税合计
     *
     * @param dto 统计区间
     * @param format to_char 分组格式(YYYY-MM-DD 或 YYYY-MM)
     */
    private async trendInvoices(
        dto: DashboardStatsDto,
        format: string
    ): Promise<Array<{ bucket: string; invoice_direction: number; total_amount: string }>> {
        const queryBuilder = this.invoiceRepository
            .createQueryBuilder('invoice')
            .select([
                `to_char(invoice.invoice_date, '${format}') AS bucket`,
                'invoice.invoice_direction AS invoice_direction',
                'COALESCE(SUM(invoice.total_amount), 0) AS total_amount',
            ])
            .where('invoice.status = :status', { status: CommonStatus.Normal })
            .groupBy(`to_char(invoice.invoice_date, '${format}')`)
            .addGroupBy('invoice.invoice_direction');
        this.applyDateRange(queryBuilder, 'invoice.invoice_date', dto);

        return queryBuilder.getRawMany();
    }

    /**
     * 支出趋势原始行:按分组桶聚合费用金额
     *
     * @param dto 统计区间
     * @param format to_char 分组格式(YYYY-MM-DD 或 YYYY-MM)
     */
    private async trendExpense(
        dto: DashboardStatsDto,
        format: string
    ): Promise<Array<{ bucket: string; total_amount: string }>> {
        const queryBuilder = this.expenseRepository
            .createQueryBuilder('expense')
            .select([
                `to_char(expense.expense_date, '${format}') AS bucket`,
                'COALESCE(SUM(expense.amount), 0) AS total_amount',
            ])
            .where('expense.status = :status', { status: CommonStatus.Normal })
            .groupBy(`to_char(expense.expense_date, '${format}')`);
        this.applyDateRange(queryBuilder, 'expense.expense_date', dto);

        return queryBuilder.getRawMany();
    }

    /**
     * 收入趋势原始行:按分组桶聚合非取消订单金额
     *
     * @param dto 统计区间
     * @param format to_char 分组格式(YYYY-MM-DD 或 YYYY-MM)
     */
    private async trendIncome(
        dto: DashboardStatsDto,
        format: string
    ): Promise<Array<{ bucket: string; total_amount: string }>> {
        const queryBuilder = this.orderRepository
            .createQueryBuilder('order')
            .select([
                `to_char(order.create_time, '${format}') AS bucket`,
                'COALESCE(SUM(order.amount), 0) AS total_amount',
            ])
            .where('order.status = :status', { status: CommonStatus.Normal })
            .andWhere('order.order_status != :cancelledStatus', {
                cancelledStatus: OrderStatus.Cancelled,
            })
            .groupBy(`to_char(order.create_time, '${format}')`);
        this.applyDateRange(queryBuilder, 'order.create_time', dto);

        return queryBuilder.getRawMany();
    }

    /**
     * 依据区间跨度选择趋势分组粒度:62 天(约 2 个月)内按天,更长按月
     *
     * @param start_date 起始日期
     * @param end_date 截止日期
     */
    private resolveGranularity(start_date: string, end_date: string): 'day' | 'month' {
        const spanDays = dayjs(end_date).diff(dayjs(start_date), 'day') + 1;
        return spanDays <= TREND_DAY_MAX_SPAN ? 'day' : 'month';
    }

    /**
     * 生成趋势分组桶序列(闭区间逐桶遍历;按月时向月首对齐)
     *
     * @param start_date 起始日期
     * @param end_date 截止日期
     * @param granularity 分组粒度
     */
    private buildBuckets(
        start_date: string,
        end_date: string,
        granularity: 'day' | 'month'
    ): string[] {
        const buckets: string[] = [];
        const format = granularity === 'day' ? 'YYYY-MM-DD' : 'YYYY-MM';
        let cursor = dayjs(start_date);
        const endDay = dayjs(end_date);

        if (granularity === 'month') {
            cursor = cursor.startOf('month');
            const endMonth = endDay.startOf('month');
            while (cursor.isBefore(endMonth) || cursor.isSame(endMonth, 'month')) {
                buckets.push(cursor.format(format));
                cursor = cursor.add(1, 'month');
            }
            return buckets;
        }

        while (cursor.isBefore(endDay) || cursor.isSame(endDay, 'day')) {
            buckets.push(cursor.format(format));
            cursor = cursor.add(1, 'day');
        }
        return buckets;
    }

    /**
     * 追加闭区间日期过滤条件(起止均含当天:止日期与次日零点比较,与列表页口径一致)
     *
     * @param queryBuilder 已带基础条件的查询构建器
     * @param field 归期字段全名(如 invoice.invoice_date)
     * @param dto 统计区间
     */
    private applyDateRange(
        queryBuilder: SelectQueryBuilder<Invoice | Expense | SalesOrder>,
        field: string,
        dto: DashboardStatsDto
    ): void {
        queryBuilder.andWhere(`${field} >= to_date(:statsStartDate, 'YYYY-MM-DD')`, {
            statsStartDate: dto.start_date,
        });
        queryBuilder.andWhere(`${field} < to_date(:statsEndDate, 'YYYY-MM-DD')`, {
            statsEndDate: dayjs(dto.end_date).add(1, 'day').format('YYYY-MM-DD'),
        });
    }

    /**
     * 数据库 numeric 聚合结果(COUNT/SUM 以字符串返回)转为两位小数数值
     *
     * @param value 聚合原始值
     */
    private toAmount(value: string | null | undefined): number {
        return Math.round(Number(value ?? 0) * 100) / 100;
    }
}
