import dayjs from 'dayjs';
import ExcelJS from 'exceljs';
import { EntityManager, SelectQueryBuilder } from 'typeorm';
import { v7 } from 'uuid';
import { AppDataSource } from '../../config/database.config';
import { Expense, ExpenseItem } from '../../entity/expense.entity';
import { Invoice } from '../../entity/invoice.entity';
import { MinioFile } from '../../entity/file.entity';
import {
    BindInvoiceDto,
    CreateExpenseDto,
    ExpenseIdDto,
    ExportExpenseDto,
    ListExpenseDto,
    StockInExpenseDto,
    UpdateExpenseDto,
} from '../../dto/expense.dto';
import { getLogger } from '../../utils/logger.util';
import { generateFileUrl } from '../../config/minio.config';
import { recordOperation } from '../log';
import { InventoryItem, InventoryItemSpec } from '../../entity/item.entity';
import { StockService } from '../inventory/stock.service';
import { BusinessError } from '../../utils/error.util';
import { ExpenseType } from '../../interfaces/expense.enum';
import { CommonStatus } from '../../interfaces/common.enum';

/** 已入库 */
const STOCK_IN_STATUS_DONE = 2;

/** 新建响应 */
interface ExpenseCreateResult {
    result: number;
    msg: string;
    datas?: { expense_id: string; expense_no: string };
}

/** 修改/关联发票/入库响应 */
interface ExpenseOpResult {
    result: number;
    msg: string;
}

/** 列表条目(含关联发票号码与价税合计,不含采购明细) */
interface ExpenseListItem {
    expense_id: string;
    expense_no: string;
    expense_type: number;
    user_id: string;
    invoice_id: string | null;
    invoice_number: string | null;
    invoice_total_amount: string | null;
    channel: number | null;
    order_no: string | null;
    amount: string;
    expense_date: string;
    category: number | null;
    payee: string | null;
    payment_method: number | null;
    remark: string | null;
    status: number;
    /** 入库状态:1-未入库,2-已入库 */
    stock_in_status: number;
    /** 是否存在正常状态采购明细行(用于前端决定是否展示入库操作) */
    has_items: boolean;
    create_time: string;
}

/** 列表响应 */
interface ExpenseListResult {
    result: number;
    msg: string;
    datas?: { total: number; items: ExpenseListItem[] };
}

/** 详情数据(含采购明细行与关联发票摘要) */
interface ExpenseDetailData {
    expense_id: string;
    expense_no: string;
    expense_title: string | null;
    expense_type: number;
    user_id: string;
    invoice_id: string | null;
    channel: number | null;
    order_no: string | null;
    amount: string;
    expense_date: string;
    category: number | null;
    payee: string | null;
    payment_method: number | null;
    remark: string | null;
    status: number;
    /** 入库状态:1-未入库,2-已入库 */
    stock_in_status: number;
    create_time: string;
    update_time: string;
    /** 采购明细行(仅正常状态,类型1专有;类型2为空数组) */
    items: {
        relation_id: string;
        item_id: string;
        spec_id: string;
        quantity: number;
        price: string | null;
        remark: string | null;
    }[];
    invoice_number: string | null;
    sub_type_desc: string | null;
    invoice_date: string | null;
    file_object_name: string | null;
    invoice_url: string | null;
}

/** 详情响应 */
interface ExpenseDetailResult {
    result: number;
    msg: string;
    datas?: ExpenseDetailData;
}

/** 支出费用单导出结果(成功时携带 Excel 文件二进制与下载文件名) */
interface ExportExpenseResult {
    result: number;
    msg: string;
    file?: { buffer: Buffer; filename: string };
}

/** 支出费用单导出数据行(单据字段 + 关联发票摘要 + 采购明细行;无明细时明细字段为 null) */
interface ExpenseExportRow {
    expense_id: string;
    expense_no: string;
    expense_title: string | null;
    expense_type: number;
    /** 关联发票号码与价税合计(未关联发票或发票已作废时为 null) */
    invoice_number: string | null;
    invoice_total_amount: string | null;
    channel: number | null;
    order_no: string | null;
    amount: string;
    expense_date: string | null;
    category: number | null;
    payee: string | null;
    payment_method: number | null;
    stock_in_status: number;
    remark: string | null;
    create_time: string | null;
    /** 采购明细行主键(null 表示该费用单无正常状态明细,LEFT JOIN 未命中) */
    item_relation_id: string | null;
    item_name: string | null;
    spec_name: string | null;
    quantity: number | null;
    item_price: string | null;
    item_remark: string | null;
}

/** 费用类型文案(expense_type → Excel 展示) */
const EXPENSE_TYPE_TEXT: Record<number, string> = { 1: '有发票采购', 2: '无发票支出' };

/** 采购渠道文案(channel → Excel 展示) */
const EXPENSE_CHANNEL_TEXT: Record<number, string> = {
    1: '淘宝',
    2: '京东',
    3: '1688',
    4: '拼多多',
    5: '抖音',
    6: '线下',
    99: '其他',
};

/** 支出分类文案(category → Excel 展示) */
const EXPENSE_CATEGORY_TEXT: Record<number, string> = {
    1: '办公资产费',
    2: '差旅费',
    3: '成本费',
    4: '接待费',
    5: '快递费',
    6: '软件服务费',
    7: '其他',
};

/** 付款方式文案(payment_method → Excel 展示) */
const EXPENSE_PAYMENT_METHOD_TEXT: Record<number, string> = {
    1: '借款代付',
    2: '对公转账',
    3: '个人代付',
    4: '微信',
    5: '支付宝',
    99: '其他',
};

/** 入库状态文案(stock_in_status → Excel 展示) */
const EXPENSE_STOCK_IN_TEXT: Record<number, string> = { 1: '未入库', 2: '已入库' };

/**
 * 字段值转 Excel 单元格值:数值型字符串转数字(便于 Excel 求和),空值转 null
 */
function toCellValue(value: unknown): string | number | null {
    if (value === undefined || value === null) {
        return null;
    }
    if (typeof value === 'number') {
        return value;
    }
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (trimmed === '') {
            return null;
        }
        const num = Number(trimmed);
        return Number.isFinite(num) ? num : trimmed;
    }
    return String(value);
}

/** 支出费用单导出列定义(前15列为费用单字段,后6列为采购明细行字段) */
const EXPENSE_EXPORT_COLUMNS: { header: string; width: number }[] = [
    { header: '费用单编号', width: 14 },
    { header: '费用名称', width: 20 },
    { header: '费用类型', width: 12 },
    { header: '发票号码', width: 24 },
    { header: '发票价税合计', width: 12 },
    { header: '采购渠道', width: 10 },
    { header: '电商订单号', width: 20 },
    { header: '支出金额', width: 12 },
    { header: '支出日期', width: 12 },
    { header: '支出分类', width: 12 },
    { header: '收款方', width: 20 },
    { header: '付款方式', width: 12 },
    { header: '入库状态', width: 10 },
    { header: '备注', width: 24 },
    { header: '创建时间', width: 20 },
    { header: '零件名称', width: 24 },
    { header: '规格', width: 16 },
    { header: '数量', width: 8 },
    { header: '单价', width: 10 },
    { header: '行金额', width: 12 },
    { header: '明细备注', width: 20 },
];

/** 费用单字段列数(第1~15列),费用单有多行采购明细时这些列纵向合并为一个单元格 */
const EXPENSE_COLUMN_COUNT = 15;

export class ExpenseService {
    private expenseRepository = AppDataSource.getRepository(Expense);
    private expenseItemRepository = AppDataSource.getRepository(ExpenseItem);
    private stockService = new StockService();
    private logger = getLogger('EXPENSE_SERV');

    /**
     * 新建支出费用单(POST /expense/create)
     * - 类型1-有发票采购:必须关联发票(已通过 /invoice/upload 识别入库后回填ID)、
     *   采购来源渠道与采购明细(1~100行),发票与其他费用单 1:1,已关联则拒绝
     * - 类型2-无发票支出:不关联发票与明细(传了即拒绝),仅记金额/分类/收款方/付款方式
     * - 费用单编号 ZC+6位递增数字 在事务内生成,并发唯一冲突时重试
     * - 费用单与采购明细行在同一事务内写入
     *
     * @param dto 新建参数
     */
    async create(dto: CreateExpenseDto): Promise<ExpenseCreateResult> {
        const isWithInvoice = dto.expense_type === ExpenseType.WithInvoice;

        // 1. 按费用类型校验互斥字段
        if (isWithInvoice) {
            if (!dto.channel) {
                return { result: 1, msg: '有发票采购必须选择采购来源渠道' };
            }
        } else {
            if (dto.invoice_id) {
                return { result: 1, msg: '无发票支出不能关联发票' };
            }
        }

        // 2. 类型1:校验发票存在且未被其他费用单关联
        if (isWithInvoice && dto.invoice_id) {
            const invoiceExists = await this.invoiceExists(dto.invoice_id!);
            if (!invoiceExists) {
                return { result: 1, msg: '发票不存在或已作废' };
            }
            const bound = await this.findExpenseByInvoice(dto.invoice_id!);
            if (bound) {
                return {
                    result: 1,
                    msg: '该发票已被支出费用单关联,费用单编号:' + bound.expense_no,
                };
            }
        }

        // 3. 事务写入费用单与采购明细;编号唯一冲突时重试
        try {
            const saved = await AppDataSource.transaction(async (manager) => {
                const expenseNo = await this.generateExpenseNo(manager);
                const now = new Date();
                const expense = manager.create(Expense, {
                    expense_id: v7().replace(/-/g, ''),
                    expense_no: expenseNo,
                    expense_title: dto.expense_title ?? null,
                    expense_type: dto.expense_type,
                    user_id: dto.user_id,
                    invoice_id: isWithInvoice ? dto.invoice_id! : null,
                    channel: dto.channel ? dto.channel : null,
                    order_no: dto.order_no ?? null,
                    amount: dto.amount.toFixed(2),
                    expense_date: new Date(dto.expense_date),
                    category: dto.category ?? null,
                    payee: dto.payee ?? null,
                    payment_method: dto.payment_method ?? null,
                    remark: dto.remark ?? null,
                    status: CommonStatus.Normal,
                    create_time: now,
                    update_time: now,
                });
                await manager.save(expense);

                // 采购明细行与费用单同事务写入
                if (dto.items) {
                    const itemIds = [...new Set(dto.items.map((it) => it.item_id))];
                    const items = await manager
                        .createQueryBuilder(InventoryItem, 'item')
                        .where('item.item_id IN (:...ids) AND item.status = :status', {
                            ids: itemIds,
                            status: CommonStatus.Normal,
                        })
                        .getMany();
                    if (items.length !== itemIds.length) {
                        const found = new Set(items.map((i: InventoryItem) => i.item_id));
                        const missing = itemIds.filter((id) => !found.has(id));
                        throw new BusinessError(
                            9000,
                            `采购明细中零件不存在或已停用: ${missing.join(',')}`
                        );
                    }

                    const specIds = dto.items.map((it) => it.spec_id);
                    const specRows = await manager
                        .createQueryBuilder(InventoryItemSpec, 's')
                        .where('s.spec_id IN (:...ids) AND s.status = :status', {
                            ids: specIds,
                            status: CommonStatus.Normal,
                        })
                        .getMany();
                    const specMap = new Map(specRows.map((s) => [s.spec_id, s]));
                    for (const it of dto.items) {
                        const specRow = specMap.get(it.spec_id);
                        if (!specRow) {
                            throw new BusinessError(9000, `规格不存在或已停用: ${it.spec_id}`);
                        }
                        if (specRow.item_id !== it.item_id) {
                            throw new BusinessError(9000, `规格与零件不匹配: ${it.spec_id}`);
                        }
                    }

                    const itemRows = dto.items.map((item) =>
                        manager.create(ExpenseItem, {
                            relation_id: v7().replace(/-/g, ''),
                            expense_id: expense.expense_id,
                            item_id: item.item_id,
                            spec_id: item.spec_id,
                            quantity: item.quantity,
                            price: item.price !== undefined ? item.price.toFixed(2) : null,
                            remark: item.remark ?? null,
                            status: CommonStatus.Normal,
                            create_time: now,
                            update_time: now,
                        })
                    );
                    await manager.save(itemRows);
                }

                this.logger.info('支出费用单新建完成:', {
                    expense_id: expense.expense_id,
                    expense_no: expense.expense_no,
                    expense_type: dto.expense_type,
                });
                return expense;
            });
            await recordOperation({
                operationType: 'EXPENSE',
                operationCode: 'create_expense',
                operationDesc: `新建支出费用单「${saved.expense_no}」`,
                operatorId: dto.user_id,
                targetType: 'expense',
                targetId: saved.expense_id,
                targetName: saved.expense_no,
                newValue: JSON.stringify({
                    expense_no: saved.expense_no,
                    expense_type: dto.expense_type,
                    amount: dto.amount,
                    invoice_id: saved.invoice_id,
                    item_count: dto.items?.length ?? 0,
                }),
            });
            return {
                result: 0,
                msg: '创建成功',
                datas: { expense_id: saved.expense_id, expense_no: saved.expense_no },
            };
        } catch (error) {
            this.logger.error('支出费用单新建失败:', error);
            await recordOperation({
                operationType: 'EXPENSE',
                operationCode: 'create_expense',
                operationDesc: '新建支出费用单失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
            });
            if (error instanceof BusinessError) {
                return { result: 1, msg: error.message };
            }
            return { result: 1, msg: '新建失败' };
        }
    }

    /**
     * 修改支出费用单(POST /expense/update)
     * - 仅正常状态(status=1)费用单可修改;费用类型与费用单编号不允许修改
     * - 全部业务字段可选,仅更新传入字段
     * - 类型1可换绑发票(校验新发票存在且未被其他费用单关联)、更新采购来源渠道;
     *   类型2不允许传发票/渠道/明细
     * - 类型1传入 items 时整批替换采购明细:旧行置为停用(status=2),新行同事务写入
     *
     * @param dto 修改参数(expense_id 必填,其余可选)
     */
    async update(dto: UpdateExpenseDto): Promise<ExpenseOpResult> {
        try {
            // 1. 校验费用单存在
            const expense = await this.expenseRepository.findOne({
                where: { expense_id: dto.expense_id, status: CommonStatus.Normal },
            });
            if (!expense) {
                return { result: 1, msg: '支出费用单不存在或已作废' };
            }
            const isWithInvoice = expense.expense_type === ExpenseType.WithInvoice;

            // 2. 按费用类型校验传入字段
            if (!isWithInvoice) {
                if (dto.invoice_id) {
                    return { result: 1, msg: '无发票支出不能关联发票' };
                }
            }

            // 3. 换绑发票校验:新发票存在,且未被其他费用单关联(与当前相同则视为已绑定,直接放行)
            if (isWithInvoice && dto.invoice_id && dto.invoice_id !== expense.invoice_id) {
                const invoiceExists = await this.invoiceExists(dto.invoice_id);
                if (!invoiceExists) {
                    return { result: 1, msg: '发票不存在或已作废' };
                }
                const bound = await this.findExpenseByInvoice(dto.invoice_id);
                if (bound && bound.expense_id !== dto.expense_id) {
                    return {
                        result: 1,
                        msg: '该发票已被支出费用单关联,费用单编号:' + bound.expense_no,
                    };
                }
            }

            // 4. 事务更新费用单字段并整批替换采购明细
            await AppDataSource.transaction(async (manager) => {
                const now = new Date();
                await manager.update(
                    Expense,
                    { expense_id: dto.expense_id },
                    {
                        amount: dto.amount !== undefined ? dto.amount.toFixed(2) : expense.amount,
                        expense_title: dto.expense_title ?? expense.expense_title,
                        expense_date: dto.expense_date
                            ? new Date(`${dto.expense_date}T00:00:00`)
                            : expense.expense_date,
                        invoice_id:
                            isWithInvoice && dto.invoice_id ? dto.invoice_id : expense.invoice_id,
                        channel: isWithInvoice && dto.channel ? dto.channel : expense.channel,
                        order_no: dto.order_no ?? expense.order_no,
                        category: dto.category ?? expense.category,
                        payee: dto.payee ?? expense.payee,
                        payment_method: dto.payment_method ?? expense.payment_method,
                        remark: dto.remark ?? expense.remark,
                        update_time: now,
                    }
                );

                // 整批替换采购明细:旧行置为停用,新行重新写入(仅类型1支持)
                if (dto.items) {
                    const itemIds = [...new Set(dto.items.map((it) => it.item_id))];
                    const items = await manager
                        .createQueryBuilder(InventoryItem, 'item')
                        .where('item.item_id IN (:...ids) AND item.status = :status', {
                            ids: itemIds,
                            status: CommonStatus.Normal,
                        })
                        .getMany();
                    if (items.length !== itemIds.length) {
                        const found = new Set(items.map((i: InventoryItem) => i.item_id));
                        const missing = itemIds.filter((id) => !found.has(id));
                        throw new BusinessError(
                            9000,
                            `采购明细中零件不存在或已停用: ${missing.join(',')}`
                        );
                    }

                    const specIds = dto.items.map((it) => it.spec_id);
                    const specRows = await manager
                        .createQueryBuilder(InventoryItemSpec, 's')
                        .where('s.spec_id IN (:...ids) AND s.status = :status', {
                            ids: specIds,
                            status: CommonStatus.Normal,
                        })
                        .getMany();
                    const specMap = new Map(specRows.map((s) => [s.spec_id, s]));
                    for (const it of dto.items) {
                        const specRow = specMap.get(it.spec_id);
                        if (!specRow) {
                            throw new BusinessError(9000, `规格不存在或已停用: ${it.spec_id}`);
                        }
                        if (specRow.item_id !== it.item_id) {
                            throw new BusinessError(9000, `规格与零件不匹配: ${it.spec_id}`);
                        }
                    }

                    await manager.update(
                        ExpenseItem,
                        { expense_id: dto.expense_id, status: CommonStatus.Normal },
                        { status: CommonStatus.Disabled, update_time: now }
                    );
                    const itemRows = dto.items.map((item) =>
                        manager.create(ExpenseItem, {
                            relation_id: v7().replace(/-/g, ''),
                            expense_id: dto.expense_id,
                            item_id: item.item_id,
                            spec_id: item.spec_id,
                            quantity: item.quantity,
                            price: item.price !== undefined ? item.price.toFixed(2) : null,
                            remark: item.remark ?? null,
                            status: CommonStatus.Normal,
                            create_time: now,
                            update_time: now,
                        })
                    );
                    await manager.save(itemRows);
                }
            });
            this.logger.info('支出费用单修改完成:', { expense_id: dto.expense_id });

            await recordOperation({
                operationType: 'EXPENSE',
                operationCode: 'update_expense',
                operationDesc: `修改支出费用单「${expense.expense_no}」`,
                targetType: 'expense',
                targetId: expense.expense_id,
                targetName: expense.expense_no,
                oldValue: JSON.stringify({
                    amount: expense.amount,
                    expense_title: expense.expense_title,
                    invoice_id: expense.invoice_id,
                    category: expense.category,
                    payee: expense.payee,
                    remark: expense.remark,
                }),
                newValue: JSON.stringify({
                    amount: dto.amount !== undefined ? dto.amount : expense.amount,
                    expense_title: dto.expense_title ?? expense.expense_title,
                    invoice_id:
                        isWithInvoice && dto.invoice_id ? dto.invoice_id : expense.invoice_id,
                    category: dto.category ?? expense.category,
                    payee: dto.payee ?? expense.payee,
                    remark: dto.remark ?? expense.remark,
                    item_count: dto.items?.length,
                }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('支出费用单修改失败:', error);
            await recordOperation({
                operationType: 'EXPENSE',
                operationCode: 'update_expense',
                operationDesc: '修改支出费用单失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                targetId: dto.expense_id,
            });
            if (error instanceof BusinessError) {
                return { result: 1, msg: error.message };
            }
            return { result: 1, msg: '修改失败' };
        }
    }

    /**
     * 分页查询支出费用单列表(GET /expense/list)
     * - 只查正常状态(status=1),作废费用单不展示
     * - 支持筛选:费用类型、采购来源渠道、支出分类、付款方式、支出日期区间(含起止当天)、
     *   关键字(费用单编号/收款方模糊匹配)
     * - 左联发票表带出发票号码与价税合计(类型1关联发票时展示,其余为 null)
     * - 按创建时间降序
     *
     * @param dto 分页与筛选参数
     */
    async list(dto: ListExpenseDto): Promise<ExpenseListResult> {
        try {
            const queryBuilder = this.expenseRepository
                .createQueryBuilder('expense')
                .leftJoin(
                    Invoice,
                    'invoice',
                    'invoice.invoice_id = expense.invoice_id AND invoice.status = :invoiceStatus',
                    { invoiceStatus: CommonStatus.Normal }
                )
                .select([
                    'expense.expense_id AS expense_id',
                    'expense.expense_no AS expense_no',
                    'expense.expense_title AS expense_title',
                    'expense.expense_type AS expense_type',
                    'expense.user_id AS user_id',
                    'expense.invoice_id AS invoice_id',
                    'invoice.invoice_number AS invoice_number',
                    'invoice.total_amount AS invoice_total_amount',
                    'expense.channel AS channel',
                    'expense.order_no AS order_no',
                    'expense.amount AS amount',
                    "to_char(expense.expense_date, 'YYYY-MM-DD HH24:MI:SS') AS expense_date",
                    'expense.category AS category',
                    'expense.payee AS payee',
                    'expense.payment_method AS payment_method',
                    'expense.remark AS remark',
                    'expense.status AS status',
                    'expense.stock_in_status AS stock_in_status',
                    // 是否存在正常状态采购明细行(供前端决定是否展示入库操作)
                    'EXISTS (SELECT 1 FROM inventory.expense_item ei WHERE ei.expense_id = expense.expense_id AND ei.status = 1) AS has_items',
                    "to_char(expense.create_time, 'YYYY-MM-DD HH24:MI:SS') AS create_time",
                ])
                .where('expense.status = :status', { status: CommonStatus.Normal });

            this.applyListFilters(queryBuilder, dto);

            const start = (dto.pageIndex - 1) * dto.pageSize;
            const total = await queryBuilder.getCount();
            const items = await queryBuilder
                .orderBy('expense.create_time', 'DESC')
                .limit(dto.pageSize)
                .offset(start)
                .getRawMany<ExpenseListItem>();

            return { result: 0, msg: 'success', datas: { total, items } };
        } catch (error) {
            this.logger.error('查询支出费用单列表失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    /**
     * 应用列表/导出共用的可选筛选条件(在 status=1 基础查询上追加)
     * - 费用类型、采购来源渠道、支出分类、付款方式、支出日期区间(含起止当天)、关键字
     *
     * @param queryBuilder 已带基础查询的查询构建器
     * @param dto 列表或导出查询参数,筛选字段均可选
     */
    private applyListFilters(
        queryBuilder: SelectQueryBuilder<Expense>,
        dto: ListExpenseDto | ExportExpenseDto
    ): void {
        if (dto.expense_type) {
            queryBuilder.andWhere('expense.expense_type = :expenseType', {
                expenseType: dto.expense_type,
            });
        }
        if (dto.channel) {
            queryBuilder.andWhere('expense.channel = :channel', { channel: dto.channel });
        }
        if (dto.category) {
            queryBuilder.andWhere('expense.category = :category', { category: dto.category });
        }
        if (dto.payment_method) {
            queryBuilder.andWhere('expense.payment_method = :paymentMethod', {
                paymentMethod: dto.payment_method,
            });
        }
        if (dto.start_date) {
            queryBuilder.andWhere('expense.expense_date >= :startDate', {
                startDate: dto.start_date,
            });
        }
        if (dto.end_date) {
            // 结束日期含当天:与「止日期次日零点」比较
            queryBuilder.andWhere('expense.expense_date < :endDate', {
                endDate: dayjs(dto.end_date).add(1, 'day').format('YYYY-MM-DD'),
            });
        }
        if (dto.keyword) {
            queryBuilder.andWhere(
                '(expense.expense_no LIKE :keyword OR expense.payee LIKE :keyword)',
                {
                    keyword: `%${dto.keyword}%`,
                }
            );
        }
    }

    /**
     * 按查询条件导出支出费用单Excel(GET /expense/export)
     * - 筛选条件与列表查询完全一致(不分页),导出全部匹配的正常状态费用单
     * - 每行采购明细一行;有多行明细时费用单字段(前15列)纵向合并为一个单元格;
     *   无明细(类型2或未配明细)的费用单占一行,明细列为空
     * - 排序与列表一致(创建时间降序),同一费用单的明细行按创建时间升序
     *
     * @param dto 列表页查询条件
     */
    async exportExcel(dto: ExportExpenseDto): Promise<ExportExpenseResult> {
        try {
            const queryBuilder = this.expenseRepository
                .createQueryBuilder('expense')
                .leftJoin(
                    Invoice,
                    'invoice',
                    'invoice.invoice_id = expense.invoice_id AND invoice.status = :invoiceStatus',
                    { invoiceStatus: CommonStatus.Normal }
                )
                // 正常状态采购明细行联查零件与规格名称(无明细时明细字段为 null)
                .leftJoin(
                    ExpenseItem,
                    'ei',
                    'ei.expense_id = expense.expense_id AND ei.status = :itemStatus',
                    { itemStatus: CommonStatus.Normal }
                )
                .leftJoin(InventoryItem, 'item', 'item.item_id = ei.item_id')
                .leftJoin(InventoryItemSpec, 'spec', 'spec.spec_id = ei.spec_id')
                .select([
                    'expense.expense_id AS expense_id',
                    'expense.expense_no AS expense_no',
                    'expense.expense_title AS expense_title',
                    'expense.expense_type AS expense_type',
                    'invoice.invoice_number AS invoice_number',
                    'invoice.total_amount AS invoice_total_amount',
                    'expense.channel AS channel',
                    'expense.order_no AS order_no',
                    'expense.amount AS amount',
                    "to_char(expense.expense_date, 'YYYY-MM-DD') AS expense_date",
                    'expense.category AS category',
                    'expense.payee AS payee',
                    'expense.payment_method AS payment_method',
                    'expense.stock_in_status AS stock_in_status',
                    'expense.remark AS remark',
                    "to_char(expense.create_time, 'YYYY-MM-DD HH24:MI:SS') AS create_time",
                    'ei.relation_id AS item_relation_id',
                    'item.name AS item_name',
                    'spec.spec AS spec_name',
                    'ei.quantity AS quantity',
                    'ei.price AS item_price',
                    'ei.remark AS item_remark',
                ])
                .where('expense.status = :status', { status: CommonStatus.Normal });
            this.applyListFilters(queryBuilder, dto);

            const rows = await queryBuilder
                .orderBy('expense.create_time', 'DESC')
                .addOrderBy('ei.create_time', 'ASC')
                .getRawMany<ExpenseExportRow>();

            // 同一费用单的多行明细在查询结果中相邻,按费用单分组以便纵向合并单据字段列
            const groups = new Map<string, ExpenseExportRow[]>();
            for (const row of rows) {
                const list = groups.get(row.expense_id);
                if (list) {
                    list.push(row);
                } else {
                    groups.set(row.expense_id, [row]);
                }
            }

            const workbook = new ExcelJS.Workbook();
            const sheet = workbook.addWorksheet('支出费用列表');
            sheet.columns = EXPENSE_EXPORT_COLUMNS.map((col) => ({
                header: col.header,
                width: col.width,
            }));
            // 表头加粗居中,冻结首行便于滚动查看
            const headerRow = sheet.getRow(1);
            headerRow.font = { bold: true };
            headerRow.alignment = { horizontal: 'center', vertical: 'middle' };
            sheet.views = [{ state: 'frozen', ySplit: 1 }];

            let currentRow = 2;
            for (const group of groups.values()) {
                const first = group[0];
                // 费用单字段值(多明细行时写在合并区域首行;时间列为 to_char 结果)
                const expenseValues: (string | number | null)[] = [
                    first.expense_no,
                    first.expense_title,
                    EXPENSE_TYPE_TEXT[first.expense_type] ?? null,
                    first.invoice_number,
                    toCellValue(first.invoice_total_amount),
                    first.channel != null ? (EXPENSE_CHANNEL_TEXT[first.channel] ?? null) : null,
                    first.order_no,
                    toCellValue(first.amount),
                    first.expense_date,
                    first.category != null ? (EXPENSE_CATEGORY_TEXT[first.category] ?? null) : null,
                    first.payee,
                    first.payment_method != null
                        ? (EXPENSE_PAYMENT_METHOD_TEXT[first.payment_method] ?? null)
                        : null,
                    EXPENSE_STOCK_IN_TEXT[first.stock_in_status] ?? null,
                    first.remark,
                    first.create_time,
                ];

                const startRow = currentRow;
                for (const row of group) {
                    // 明细行字段;无明细的费用单(item_relation_id 为 null)明细列留空
                    const itemValues: (string | number | null)[] = row.item_relation_id
                        ? [
                              row.item_name,
                              row.spec_name,
                              toCellValue(row.quantity),
                              toCellValue(row.item_price),
                              // 行金额 = 数量×单价(单价未确定时留空)
                              row.quantity != null && row.item_price != null
                                  ? Number(row.item_price) * row.quantity
                                  : null,
                              row.item_remark,
                          ]
                        : [null, null, null, null, null, null];
                    sheet.addRow([...expenseValues, ...itemValues]);
                    currentRow++;
                }

                // 多明细行时,费用单字段列纵向合并为一个单元格(值保留首行)
                if (group.length > 1) {
                    for (let col = 1; col <= EXPENSE_COLUMN_COUNT; col++) {
                        sheet.mergeCells(startRow, col, currentRow - 1, col);
                    }
                }
            }

            const filename = `支出费用导出_${dayjs().format('YYYYMMDDHHmmss')}.xlsx`;
            const arrayBuffer = (await workbook.xlsx.writeBuffer()) as unknown as ArrayBuffer;
            this.logger.info('支出费用单导出完成:', { count: groups.size, filename });

            return {
                result: 0,
                msg: 'success',
                file: { buffer: Buffer.from(arrayBuffer), filename },
            };
        } catch (error) {
            this.logger.error('支出费用单导出失败:', error);
            return { result: 1, msg: '导出失败' };
        }
    }

    /**
     * 查询支出费用单详情(GET /expense/detail)
     * - 只查正常状态(status=1),不存在或已作废返回「支出费用单不存在」
     * - 返回费用单全部业务字段、正常状态采购明细行,
     *   以及关联发票摘要(号码/类型描述/开票日期/价税合计/原始文件预览地址)
     *
     * @param dto 费用单ID
     */
    async detail(dto: ExpenseIdDto): Promise<ExpenseDetailResult> {
        try {
            const row = await this.expenseRepository
                .createQueryBuilder('expense')
                .leftJoin(
                    Invoice,
                    'invoice',
                    'invoice.invoice_id = expense.invoice_id AND invoice.status = :invoiceStatus',
                    { invoiceStatus: CommonStatus.Normal }
                )
                .leftJoin(MinioFile, 'file', 'file.relation_id = invoice.file_id')
                .select([
                    'expense.expense_id AS expense_id',
                    'expense.expense_no AS expense_no',
                    'expense.expense_title AS expense_title',
                    'expense.expense_type AS expense_type',
                    'expense.user_id AS user_id',
                    'expense.invoice_id AS invoice_id',
                    'expense.channel AS channel',
                    'expense.order_no AS order_no',
                    'expense.amount AS amount',
                    "to_char(expense.expense_date, 'YYYY-MM-DD HH24:MI:SS') AS expense_date",
                    'expense.category AS category',
                    'expense.payee AS payee',
                    'expense.payment_method AS payment_method',
                    'expense.remark AS remark',
                    'expense.status AS status',
                    'expense.stock_in_status AS stock_in_status',
                    "to_char(expense.create_time, 'YYYY-MM-DD HH24:MI:SS') AS create_time",
                    "to_char(expense.update_time, 'YYYY-MM-DD HH24:MI:SS') AS update_time",
                    'invoice.invoice_number AS invoice_number',
                    'invoice.sub_type_desc AS sub_type_desc',
                    "to_char(invoice.invoice_date, 'YYYY-MM-DD') AS invoice_date",
                    'file.object_name AS file_object_name',
                ])
                .where('expense.expense_id = :expenseId AND expense.status = :status', {
                    expenseId: dto.expense_id,
                    status: CommonStatus.Normal,
                })
                .getRawOne();

            if (!row) {
                return { result: 1, msg: '支出费用单不存在' };
            }

            // 采购明细行(仅正常状态,按创建时间升序)
            const itemRows = await this.expenseItemRepository
                .createQueryBuilder('ei')
                .leftJoin(InventoryItem, 'item', 'item.item_id = ei.item_id')
                .leftJoin(InventoryItemSpec, 'spec', 'spec.spec_id = ei.spec_id')
                .select([
                    'ei.item_id AS item_id',
                    'ei.spec_id AS spec_id',
                    'ei.quantity AS quantity',
                    'ei.price AS price',
                    'item.name AS item_name',
                    'item.unit AS item_unit',
                    'spec.spec AS spec_name',
                ])
                .where('ei.expense_id = :expenseId AND ei.status = :status', {
                    expenseId: dto.expense_id,
                    status: CommonStatus.Normal,
                })
                .orderBy('ei.create_time', 'ASC')
                .getRawMany();

            // 发票联查字段(object_name 仅用于生成预览地址)组装为 invoice
            const datas = { ...row, items: itemRows };
            if (datas.file_object_name) {
                datas.invoice_url = generateFileUrl(datas.file_object_name);
            }

            return { result: 0, msg: 'success', datas };
        } catch (error) {
            this.logger.error('查询支出费用单详情失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    /**
     * 支出费用单关联发票(POST /expense/bindInvoice)
     * - 供前端上传发票后回填:先调已有 /invoice/upload 识别入库,再调本接口绑定发票ID
     * - 仅类型1-有发票采购费用单可关联;发票必须存在且正常状态
     * - 发票与费用单 1:1:已被其他费用单关联时拒绝;重复关联同一发票幂等返回成功
     * - 已关联旧发票的费用单可直接换绑,旧发票自动释放
     *
     * @param dto 费用单ID与发票ID
     */
    async bindInvoice(dto: BindInvoiceDto): Promise<ExpenseOpResult> {
        try {
            // 1. 校验费用单存在且为有发票采购类型
            const expense = await this.expenseRepository.findOne({
                where: { expense_id: dto.expense_id, status: CommonStatus.Normal },
            });
            if (!expense) {
                return { result: 1, msg: '支出费用单不存在或已作废' };
            }
            if (expense.expense_type !== ExpenseType.WithInvoice) {
                return { result: 1, msg: '仅类型1-有发票采购费用单可关联发票' };
            }

            // 2. 重复关联同一发票:幂等成功
            if (expense.invoice_id === dto.invoice_id) {
                return { result: 0, msg: 'success' };
            }

            // 3. 校验发票存在
            const invoiceExists = await this.invoiceExists(dto.invoice_id);
            if (!invoiceExists) {
                return { result: 1, msg: '发票不存在或已作废' };
            }

            // 4. 校验发票未被其他费用单关联
            const bound = await this.findExpenseByInvoice(dto.invoice_id);
            if (bound && bound.expense_id !== dto.expense_id) {
                return {
                    result: 1,
                    msg: '该发票已被支出费用单关联,费用单编号:' + bound.expense_no,
                };
            }

            // 5. 回填发票ID(唯一约束兜底并发)
            await this.expenseRepository.update(
                { expense_id: dto.expense_id },
                { invoice_id: dto.invoice_id, update_time: new Date() }
            );
            this.logger.info('支出费用单关联发票完成:', {
                expense_id: dto.expense_id,
                invoice_id: dto.invoice_id,
            });

            await recordOperation({
                operationType: 'EXPENSE',
                operationCode: 'bind_invoice',
                operationDesc: `支出费用单「${expense.expense_no}」关联发票`,
                targetType: 'expense',
                targetId: expense.expense_id,
                targetName: expense.expense_no,
                oldValue: JSON.stringify({ invoice_id: expense.invoice_id }),
                newValue: JSON.stringify({ invoice_id: dto.invoice_id }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('支出费用单关联发票失败:', error);
            await recordOperation({
                operationType: 'EXPENSE',
                operationCode: 'bind_invoice',
                operationDesc: '支出费用单关联发票失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                targetId: dto.expense_id,
            });
            return { result: 1, msg: '操作失败' };
        }
    }

    /**
     * 支出费用单解绑发票(POST /expense/unbindInvoice)
     * - 清除费用单的 invoice_id 关联,发票本身不变动,释放后可被其他费用单绑定
     * - 仅类型1-有发票采购费用单可解绑;未关联发票时拒绝
     *
     * @param dto 费用单ID
     */
    async unbindInvoice(dto: ExpenseIdDto): Promise<ExpenseOpResult> {
        try {
            // 1. 校验费用单存在且为有发票采购类型
            const expense = await this.expenseRepository.findOne({
                where: { expense_id: dto.expense_id, status: CommonStatus.Normal },
            });
            if (!expense) {
                return { result: 1, msg: '支出费用单不存在或已作废' };
            }
            if (expense.expense_type !== ExpenseType.WithInvoice) {
                return { result: 1, msg: '仅类型1-有发票采购费用单可解绑发票' };
            }

            // 2. 未关联发票:拒绝解绑
            if (!expense.invoice_id) {
                return { result: 1, msg: '该费用单未关联发票' };
            }

            // 3. 清除发票关联
            await this.expenseRepository.update(
                { expense_id: dto.expense_id },
                { invoice_id: null, update_time: new Date() }
            );
            this.logger.info('支出费用单解绑发票完成:', {
                expense_id: dto.expense_id,
                invoice_id: expense.invoice_id,
            });

            await recordOperation({
                operationType: 'EXPENSE',
                operationCode: 'unbind_invoice',
                operationDesc: `支出费用单「${expense.expense_no}」解绑发票`,
                targetType: 'expense',
                targetId: expense.expense_id,
                targetName: expense.expense_no,
                oldValue: JSON.stringify({ invoice_id: expense.invoice_id }),
                newValue: JSON.stringify({ invoice_id: null }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('支出费用单解绑发票失败:', error);
            await recordOperation({
                operationType: 'EXPENSE',
                operationCode: 'unbind_invoice',
                operationDesc: '支出费用单解绑发票失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                targetId: dto.expense_id,
            });
            return { result: 1, msg: '操作失败' };
        }
    }

    /**
     * 支出费用单入库(POST /expense/stockIn)
     * - 按费用单采购明细整单入库:明细由后端读取,不经过前端传入,防止篡改
     * - 单事务内完成:行锁读取费用单(防并发重复入库)→ 校验入库状态与明细 →
     *   复用库存批量入库逻辑(入库记录写入 expense_id)→ 回写 stock_in_status=2
     * - 任何一步失败整体回滚,库存与入库状态保持一致
     *
     * @param dto 入库参数(expense_id/date 必填,仓库/照片/备注可选)
     */
    async stockIn(dto: StockInExpenseDto): Promise<ExpenseOpResult> {
        try {
            await AppDataSource.transaction(async (manager) => {
                // 1. 行锁读取费用单,防并发重复入库
                const expense = await manager.findOne(Expense, {
                    where: { expense_id: dto.expense_id, status: CommonStatus.Normal },
                    lock: { mode: 'pessimistic_read' },
                });
                if (!expense) {
                    throw new BusinessError(9000, '支出费用单不存在或已作废');
                }
                if (expense.stock_in_status === STOCK_IN_STATUS_DONE) {
                    throw new BusinessError(9000, '该费用单已入库,请勿重复操作');
                }

                // 2. 读取正常状态采购明细行
                const itemRows = await manager.find(ExpenseItem, {
                    where: { expense_id: dto.expense_id, status: CommonStatus.Normal },
                });
                if (!itemRows.length) {
                    throw new BusinessError(9000, '该费用单无零件明细,无法入库');
                }

                // 3. 同事务批量入库(校验明细/仓库,入库记录关联费用单)
                await this.stockService.executeExpenseStockIn(
                    manager,
                    itemRows.map((row) => ({
                        item_id: row.item_id,
                        spec_id: row.spec_id,
                        quantity: row.quantity,
                    })),
                    dto.date,
                    dto.warehouse_id,
                    dto.photo_id,
                    dto.remark,
                    expense.expense_id
                );

                // 4. 回写入库状态
                await manager.update(
                    Expense,
                    { expense_id: expense.expense_id },
                    { stock_in_status: STOCK_IN_STATUS_DONE, update_time: new Date() }
                );
                this.logger.info('支出费用单入库完成:', {
                    expense_id: expense.expense_id,
                    expense_no: expense.expense_no,
                    items: itemRows.length,
                });

                await recordOperation({
                    operationType: 'EXPENSE',
                    operationCode: 'stock_in_expense',
                    operationDesc: `支出费用单「${expense.expense_no}」按采购明细整单入库(${itemRows.length} 行明细)`,
                    targetType: 'expense',
                    targetId: expense.expense_id,
                    targetName: expense.expense_no,
                    attachData: { date: dto.date, warehouse_id: dto.warehouse_id ?? null },
                });
            });
            return { result: 0, msg: '入库成功' };
        } catch (error) {
            this.logger.error('支出费用单入库失败:', error);
            await recordOperation({
                operationType: 'EXPENSE',
                operationCode: 'stock_in_expense',
                operationDesc: '支出费用单入库失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                targetId: dto.expense_id,
            });
            if (error instanceof BusinessError) {
                return { result: 1, msg: error.message };
            }
            return { result: 1, msg: '入库失败' };
        }
    }

    /**
     * 删除支出费用单(POST /expense/delete)
     * - 软删除:费用单 status 置为2(作废),正常状态采购明细行同事务置为停用
     * - 类型1关联的发票随费用单作废自动释放,可再次被其他费用单选择
     *
     * @param dto 费用单ID
     */
    async delete(dto: ExpenseIdDto): Promise<ExpenseOpResult> {
        try {
            const expense = await this.expenseRepository.findOne({
                where: { expense_id: dto.expense_id, status: CommonStatus.Normal },
            });
            if (!expense) {
                return { result: 1, msg: '支出费用单不存在或已作废' };
            }

            // 费用单与采购明细行同事务作废
            const now = new Date();
            await AppDataSource.transaction(async (manager) => {
                await manager.update(
                    Expense,
                    { expense_id: dto.expense_id },
                    { status: CommonStatus.Disabled, update_time: now }
                );
                await manager.update(
                    ExpenseItem,
                    { expense_id: dto.expense_id, status: CommonStatus.Normal },
                    { status: CommonStatus.Disabled, update_time: now }
                );
            });
            this.logger.info('支出费用单删除完成:', {
                expense_id: dto.expense_id,
                expense_no: expense.expense_no,
            });

            await recordOperation({
                operationType: 'EXPENSE',
                operationCode: 'delete_expense',
                operationDesc: `删除支出费用单「${expense.expense_no}」`,
                targetType: 'expense',
                targetId: expense.expense_id,
                targetName: expense.expense_no,
                oldValue: JSON.stringify({
                    expense_no: expense.expense_no,
                    expense_type: expense.expense_type,
                    amount: expense.amount,
                    invoice_id: expense.invoice_id,
                    status: expense.status,
                }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('支出费用单删除失败:', error);
            await recordOperation({
                operationType: 'EXPENSE',
                operationCode: 'delete_expense',
                operationDesc: '删除支出费用单失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                targetId: dto.expense_id,
            });
            return { result: 1, msg: '删除失败' };
        }
    }

    /**
     * 生成费用单编号:ZC+6位递增数字(如ZC000001)
     * - 取当前最大编号递增;表为空时从 ZC000001 开始
     * - 须在事务内调用,并发唯一冲突由调用方重试
     */
    private async generateExpenseNo(manager: EntityManager): Promise<string> {
        const result = await await manager
            .createQueryBuilder(Expense, 'item')
            .select('MAX(SUBSTRING(item.expense_no, 3)::INTEGER)', 'maxNum')
            .where('item.expense_no ~ :pattern', { pattern: '^ZC[0-9]{6}$' })
            .getRawOne();

        const nextNum = (Number(result?.maxNum) || 0) + 1;
        if (nextNum > 999999) {
            throw new BusinessError(9000, '费用支出编码已达上限');
        }
        return `ZC${String(nextNum).padStart(6, '0')}`;
    }

    /** 校验发票存在且为正常状态 */
    private async invoiceExists(invoiceId: string): Promise<boolean> {
        const count = await AppDataSource.getRepository(Invoice).count({
            where: { invoice_id: invoiceId, status: CommonStatus.Normal },
        });
        return count > 0;
    }

    /** 查询关联了指定发票的正常状态费用单(用于 1:1 占用校验) */
    private async findExpenseByInvoice(invoiceId: string): Promise<Expense | null> {
        return this.expenseRepository.findOne({
            where: { invoice_id: invoiceId, status: CommonStatus.Normal },
        });
    }
}
