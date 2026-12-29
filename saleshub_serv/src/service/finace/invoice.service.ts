import * as path from 'path';
import dayjs from 'dayjs';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import pLimit from 'p-limit';
import { In, QueryDeepPartialEntity, SelectQueryBuilder } from 'typeorm';
import { AppDataSource } from '../../config/database.config';
import { Expense } from '../../entity/expense.entity';
import { Invoice } from '../../entity/invoice.entity';
import { SalesOrder } from '../../entity/salesOrder.entity';
import { MinioFile } from '../../entity/file.entity';
import { User } from '../../entity/user.entity';
import {
    ListInvoiceDto,
    ExportInvoiceDto,
    InvoiceIdDto,
    TaxFileInvoiceDto,
    ReimburseInvoiceDto,
    UpdateInvoiceDto,
} from '../../dto/invoice.dto';
import { getLogger } from '../../utils/logger.util';
import { generateFileUrl, getFileBuffer, minioConfig } from '../../config/minio.config';
import { recordOperation } from '../log';
import { CommonStatus } from '../../interfaces/common.enum';
import { InvoiceDirection } from '../../interfaces/invoice.enum';

/** 发票列表条目(轻量字段,不含明细等 JSONB 大字段) */
interface InvoiceListItem {
    invoice_id: string;
    user_id: string;
    /** 上传识别人员姓名(admin_user.name,按 user_id 关联) */
    user_name: string | null;
    file_id: string;
    invoice_type: number;
    sub_type: string;
    sub_type_desc: string | null;
    title: string | null;
    invoice_code: string | null;
    invoice_number: string;
    invoice_date: Date | null;
    pretax_amount: string | null;
    tax_amount: string | null;
    total_amount: string | null;
    seller_name: string | null;
    buyer_name: string | null;
    invoice_nature: number | null;
    invoice_purpose: number | null;
    /** 是否对公转账:1-非对公,2-对公转账 */
    is_corporate: number;
    is_tax_filed: number;
    tax_filed_time: string | null;
    tax_filed_by: string | null;
    is_reimbursed: number;
    reimbursed_time: string | null;
    reimbursed_by: string | null;
    status: number;
    /** 进销项方向:1-进项,2-销项 */
    invoice_direction: number;
    create_time: Date;
    /** 购买的产品名称(明细 items 条目 Name 合并,多个以英文逗号分隔) */
    item_names: string | null;
}

/** 发票列表响应 */
interface InvoiceListResult {
    result: number;
    msg: string;
    datas?: { total: number; items: InvoiceListItem[] };
}

/** 未绑定支出费用单的实开发票列表响应(不分页,无total) */
interface UnboundInvoiceListResult {
    result: number;
    msg: string;
    datas?: { items: InvoiceListItem[] };
}

/** 发票轻量字段查询列(list/listUnbound/listUnboundOrder/export 共用,不含明细大字段) */
const INVOICE_BASE_SELECT = [
    'invoice.invoice_id AS invoice_id',
    'invoice.tag AS tag',
    'invoice.user_id AS user_id',
    'uploader.name AS user_name',
    'invoice.file_id AS file_id',
    'invoice.invoice_type AS invoice_type',
    'invoice.sub_type AS sub_type',
    'invoice.sub_type_desc AS sub_type_desc',
    'invoice.title AS title',
    'invoice.invoice_code AS invoice_code',
    'invoice.invoice_number AS invoice_number',
    "to_char(invoice.invoice_date, 'YYYY-MM-DD') AS invoice_date",
    'invoice.pretax_amount AS pretax_amount',
    'invoice.tax_amount AS tax_amount',
    'invoice.total_amount AS total_amount',
    'invoice.seller_name AS seller_name',
    'invoice.buyer_name AS buyer_name',
    'invoice.invoice_nature AS invoice_nature',
    'invoice.invoice_purpose AS invoice_purpose',
    'invoice.is_corporate AS is_corporate',
    'invoice.is_tax_filed AS is_tax_filed',
    "to_char(invoice.tax_filed_time, 'YYYY-MM-DD HH24:MI:SS') AS tax_filed_time",
    'invoice.tax_filed_by AS tax_filed_by',
    'invoice.is_reimbursed AS is_reimbursed',
    "to_char(invoice.reimbursed_time, 'YYYY-MM-DD HH24:MI:SS') AS reimbursed_time",
    'invoice.reimbursed_by AS reimbursed_by',
    'invoice.status AS status',
    'invoice.invoice_direction AS invoice_direction',
    "to_char(invoice.create_time, 'YYYY-MM-DD HH24:MI:SS') AS create_time",
];

/** 发票列表查询列(list/listUnbound/listUnboundOrder 共用):轻量字段 + 合并的产品名称 */
const INVOICE_LIST_SELECT = [
    ...INVOICE_BASE_SELECT,
    // 购买的产品名称:展开明细 items 数组,合并条目 Name(去重,英文逗号分隔)
    "(SELECT string_agg(DISTINCT t->>'Name', ',') " +
        'FROM jsonb_array_elements(invoice.items) t) AS item_names',
];

/** 发票导出查询列(export 专用):轻量字段 + 税号/开票人/备注 + 明细条目数组(导出时逐条展开为行) */
const INVOICE_EXPORT_SELECT = [
    ...INVOICE_BASE_SELECT,
    'invoice.seller_tax_id AS seller_tax_id',
    'invoice.buyer_tax_id AS buyer_tax_id',
    'invoice.issuer AS issuer',
    'invoice.remark AS remark',
    'invoice.items AS items',
];

/** 发票详情数据(含明细 items 与原始文件地址,排除 detail/raw_response/ocr_request_id/ocr_code) */
interface InvoiceDetailData extends Omit<InvoiceListItem, 'create_time' | 'tax_filed_time'> {
    biz_type: string | null;
    biz_id: string | null;
    page: number | null;
    total_amount_cn: string | null;
    seller_tax_id: string | null;
    buyer_tax_id: string | null;
    remark: string | null;
    issuer: string | null;
    items: Record<string, unknown>[] | null;
    tax_filed_time: Date | null;
    create_time: Date;
    update_time: Date;
    /** 原始发票文件(图片/PDF)预览地址 */
    file_url: string;
}

/** 发票详情响应 */
interface InvoiceDetailResult {
    result: number;
    msg: string;
    datas?: InvoiceDetailData;
}

/** 报税操作响应 */
interface TaxFileInvoiceResult {
    result: number;
    msg: string;
    datas?: { updated_count: number };
}

/** 报销操作响应 */
interface ReimburseInvoiceResult {
    result: number;
    msg: string;
    datas?: { updated_count: number };
}

/** 删除发票响应 */
interface InvoiceOpResult {
    result: number;
    msg: string;
}

/** 发票导出数据行(轻量字段 + 税号/开票人/备注 + 明细条目数组) */
interface InvoiceExportRow extends InvoiceListItem {
    seller_tax_id: string | null;
    buyer_tax_id: string | null;
    issuer: string | null;
    remark: string | null;
    items: Record<string, unknown>[] | null;
}

/** 发票导出结果(成功时携带 Excel 文件二进制与下载文件名) */
interface ExportInvoiceResult {
    result: number;
    msg: string;
    file?: { buffer: Buffer; filename: string };
}

/** 发票性质文案(invoice_nature → Excel 展示) */
const INVOICE_NATURE_TEXT: Record<number, string> = { 1: '实开', 2: '进项抵扣' };

/** 发票用途文案(invoice_purpose → Excel 展示) */
const INVOICE_PURPOSE_TEXT: Record<number, string> = {
    1: '办公资产费',
    2: '差旅费',
    3: '成本费',
    4: '接待费',
    5: '快递费',
    99: '其他',
};

/** 对公转账文案(is_corporate → Excel 展示) */
const INVOICE_CORPORATE_TEXT: Record<number, string> = { 1: '非对公', 2: '对公转账' };

/**
 * 取明细条目字段值:不同票种 OCR 返回的字段名不同(如数电票 Total/专票 AmountWithoutTax),
 * 按候选键依次取第一个非空值
 *
 * @param item 明细条目原始对象
 * @param keys 候选字段名列表
 */
function getItemValue(item: Record<string, unknown>, keys: string[]): unknown {
    for (const key of keys) {
        const value = item[key];
        if (value !== undefined && value !== null && String(value) !== '') {
            return value;
        }
    }
    return null;
}

/**
 * OCR 字段值转 Excel 单元格值:数值型字符串转数字(便于 Excel 求和),空值转 null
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
        // 税率(如 1%)、含单位数量等非纯数值保持原文本
        return Number.isFinite(num) ? num : trimmed;
    }
    return String(value);
}

/** 发票导出列定义(前19列为票面字段,后8列为明细条目字段) */
const EXPORT_COLUMNS: { header: string; width: number }[] = [
    { header: '发票号码', width: 22 },
    { header: '开票日期', width: 12 },
    { header: '发票类型', width: 18 },
    { header: '进销项方向', width: 12 },
    { header: '发票性质', width: 10 },
    { header: '发票用途', width: 12 },
    { header: '销售方名称', width: 30 },
    { header: '销售方税号', width: 22 },
    { header: '购买方名称', width: 30 },
    { header: '购买方税号', width: 22 },
    { header: '税前金额', width: 12 },
    { header: '税额', width: 10 },
    { header: '价税合计', width: 12 },
    { header: '报税状态', width: 10 },
    { header: '报销状态', width: 10 },
    { header: '转账方式', width: 12 },
    { header: '上传人', width: 10 },
    { header: '上传时间', width: 20 },
    { header: '开票人', width: 10 },
    { header: '备注', width: 24 },
    { header: '项目名称', width: 24 },
    { header: '规格型号', width: 12 },
    { header: '单位', width: 8 },
    { header: '数量', width: 8 },
    { header: '单价', width: 10 },
    { header: '明细金额', width: 12 },
    { header: '税率', width: 8 },
    { header: '明细税额', width: 10 },
];

/** 票面字段列数(第1~20列),发票有多条明细时这些列纵向合并为一个单元格 */
const INVOICE_COLUMN_COUNT = 20;

/** 发票原始文件导出查询行(重命名所需字段 + 关联原始文件的 bucket/对象键/MIME类型) */
interface InvoiceFileExportRow {
    invoice_date: string | null;
    file_id: string | null;
    seller_name: string | null;
    total_amount: string | null;
    /** MinIO 对象键(为空表示发票无关联原始文件,导出时跳过) */
    file_object_name: string | null;
    file_bucket: string | null;
    file_mime_type: string | null;
}

/** 原始文件并发下载数(与OCR识别并发同量级,避免大量发票时占用过多连接) */
const FILE_DOWNLOAD_CONCURRENCY = 5;

/** 导出文件名中销售方名称的最大保留长度 */
const FILE_NAME_SELLER_MAX_LENGTH = 10;

/** 文件名非法字符(Windows 保留字符与控制符),替换为空 */
const FILE_NAME_ILLEGAL_CHARS = /[\\/:*?"<>|]/g;

/**
 * 解析导出文件扩展名:优先取原始对象键的扩展名,无扩展名时按 MIME 类型兜底
 *
 * @param objectName MinIO 对象键
 * @param mimeType MIME 类型
 */
function resolveFileExtension(objectName: string | null, mimeType: string | null): string {
    const ext = path.extname(objectName ?? '').toLowerCase();
    if (ext) {
        return ext;
    }
    if (mimeType === 'application/pdf') {
        return '.pdf';
    }
    if (mimeType && mimeType.startsWith('image/')) {
        return `.${mimeType.slice('image/'.length).replace('jpeg', 'jpg')}`;
    }
    return '';
}

/**
 * 构造导出zip内的发票文件名:序号_销售方名称_金额.扩展名
 * - 销售方名称清理文件名非法字符后截取前10字符,为空时以「未知」兜底
 * - 金额取价税合计原始值;扩展名取原始对象键,无扩展名时按 MIME 类型兜底
 *
 * @param row 发票查询行(含关联文件信息)
 * @param index 序号(1起,与Excel导出排序一致)
 */
function buildInvoiceFileName(row: InvoiceFileExportRow, index: number): string {
    const seller =
        (row.seller_name ?? '')
            .replace(FILE_NAME_ILLEGAL_CHARS, '')
            .trim()
            .slice(0, FILE_NAME_SELLER_MAX_LENGTH) || '未知';
    const amount = (row.total_amount ?? '').toString().trim();
    const invoiceDate = (row.invoice_date ?? '').toString().trim();
    const ext = resolveFileExtension(row.file_object_name, row.file_mime_type);
    return `${index}_${invoiceDate}_${seller}_${amount}${ext}`;
}

export class InvoiceService {
    private invoiceRepository = AppDataSource.getRepository(Invoice);
    private expenseRepository = AppDataSource.getRepository(Expense);
    private salesOrderRepository = AppDataSource.getRepository(SalesOrder);
    private logger = getLogger('INVOICE_SERV');

    /** 进销项方向:1-进项发票,2-销项发票 */

    /**
     * 分页查询发票列表(GET /invoice/list)
     * - 只查正常状态(status=1),作废发票不展示
     * - 不按用户过滤,查询全部发票
     * - 支持筛选:进销项方向(进项/销项独立页面各自固定传入)、发票性质、发票用途、
     *   对公转账标识、报税状态、报销状态、开票日期区间(含起止当天)、关键字
     *   (对发票号码/销售方名称/购买方名称模糊匹配)
     * - 按创建时间降序,返回轻量字段(不含 items 等大字段)
     *
     * @param dto 分页与筛选参数
     */
    async list(dto: ListInvoiceDto): Promise<InvoiceListResult> {
        try {
            const queryBuilder = this.invoiceRepository
                .createQueryBuilder('invoice')
                .select(INVOICE_LIST_SELECT)
                .leftJoin(User, 'uploader', 'uploader.user_id = invoice.user_id')
                .where('invoice.status = :status', { status: CommonStatus.Normal });

            this.applyListFilters(queryBuilder, dto);

            const start = (dto.pageIndex - 1) * dto.pageSize;
            const total = await queryBuilder.getCount();
            const items = await queryBuilder
                .orderBy('invoice.invoice_date', 'DESC')
                .addOrderBy('invoice.create_time', 'DESC')
                .limit(dto.pageSize)
                .offset(start)
                .getRawMany<InvoiceListItem>();

            return { result: 0, msg: 'success', datas: { total, items } };
        } catch (error) {
            this.logger.error('查询发票列表失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    /**
     * 应用列表/导出共用的可选筛选条件(在 status=1 基础查询上追加)
     * - 进销项方向、价税合计、发票性质、发票用途、对公转账标识、报税状态、
     *   报销状态、开票日期区间(含起止当天)、关键字、标签
     *
     * @param queryBuilder 已带基础查询的查询构建器
     * @param dto 列表或导出查询参数,筛选字段均可选
     */
    private applyListFilters(
        queryBuilder: SelectQueryBuilder<Invoice>,
        dto: ListInvoiceDto | ExportInvoiceDto
    ): void {
        if (dto.invoice_direction) {
            queryBuilder.andWhere('invoice.invoice_direction = :invoiceDirection', {
                invoiceDirection: dto.invoice_direction,
            });
        }
        if (dto.total_amount !== undefined) {
            // 价税合计精确匹配(NUMERIC 列与数值参数直接比较,numeric 等值不受尾零影响)
            queryBuilder.andWhere('invoice.total_amount = :totalAmount', {
                totalAmount: dto.total_amount,
            });
        }
        if (dto.invoice_nature) {
            queryBuilder.andWhere('invoice.invoice_nature = :invoiceNature', {
                invoiceNature: dto.invoice_nature,
            });
        }
        if (dto.invoice_purpose) {
            queryBuilder.andWhere('invoice.invoice_purpose = :invoicePurpose', {
                invoicePurpose: dto.invoice_purpose,
            });
        }
        if (dto.is_corporate) {
            queryBuilder.andWhere('invoice.is_corporate = :isCorporate', {
                isCorporate: dto.is_corporate,
            });
        }
        if (dto.is_tax_filed) {
            queryBuilder.andWhere('invoice.is_tax_filed = :isTaxFiled', {
                isTaxFiled: dto.is_tax_filed,
            });
        }
        if (dto.is_reimbursed) {
            queryBuilder.andWhere('invoice.is_reimbursed = :isReimbursed', {
                isReimbursed: dto.is_reimbursed,
            });
        }
        if (dto.start_date) {
            queryBuilder.andWhere("invoice.invoice_date >= to_date(:startDate, 'YYYY-MM-DD')", {
                startDate: dto.start_date,
            });
        }
        if (dto.end_date) {
            // 结束日期含当天:与「止日期次日零点」比较
            queryBuilder.andWhere("invoice.invoice_date < to_date(:endDate, 'YYYY-MM-DD')", {
                endDate: dayjs(dto.end_date).add(1, 'day').format('YYYY-MM-DD'),
            });
        }
        if (dto.keyword) {
            queryBuilder.andWhere(
                '(invoice.invoice_number LIKE :keyword ' +
                    'OR invoice.seller_name LIKE :keyword ' +
                    'OR invoice.buyer_name LIKE :keyword)',
                { keyword: `%${dto.keyword}%` }
            );
        }
        if (dto.tag) {
            queryBuilder.andWhere('invoice.tag LIKE :tag', { tag: `%${dto.tag}%` });
        }
    }

    /**
     * 按查询条件导出发票Excel(GET /invoice/export)
     * - 筛选条件与列表查询完全一致(不分页),导出全部匹配的正常状态发票
     * - 每条明细条目一行;发票有多条明细时,票面字段(前19列)纵向合并为一个单元格
     * - 无明细的发票占一行,明细列为空
     * - 排序与列表一致(开票日期、创建时间降序)
     *
     * @param dto 列表页查询条件
     */
    async exportExcel(dto: ExportInvoiceDto): Promise<ExportInvoiceResult> {
        try {
            const queryBuilder = this.invoiceRepository
                .createQueryBuilder('invoice')
                .select(INVOICE_EXPORT_SELECT)
                .leftJoin(User, 'uploader', 'uploader.user_id = invoice.user_id')
                .where('invoice.status = :status', { status: CommonStatus.Normal });
            this.applyListFilters(queryBuilder, dto);

            const rows = await queryBuilder
                .orderBy('invoice.invoice_date', 'DESC')
                .addOrderBy('invoice.seller_name', 'ASC')
                .addOrderBy('invoice.create_time', 'DESC')
                .getRawMany<InvoiceExportRow>();

            const workbook = new ExcelJS.Workbook();
            const sheet = workbook.addWorksheet('发票列表');
            sheet.columns = EXPORT_COLUMNS.map((col) => ({
                header: col.header,
                width: col.width,
            }));
            // 表头加粗居中,冻结首行便于滚动查看
            const headerRow = sheet.getRow(1);
            headerRow.font = { bold: true };
            headerRow.alignment = { horizontal: 'center', vertical: 'middle' };
            sheet.views = [{ state: 'frozen', ySplit: 1 }];

            let currentRow = 2;
            for (const row of rows) {
                // 票面字段值(多明细时写在合并区域首行;create_time 为 to_char 结果,类型声明为 Date)
                const invoiceValues: (string | number | Date | null)[] = [
                    row.invoice_number,
                    row.invoice_date instanceof Date
                        ? dayjs(row.invoice_date).format('YYYY-MM-DD')
                        : row.invoice_date,
                    row.sub_type_desc || row.sub_type,
                    row.invoice_direction === InvoiceDirection.Output ? '销项' : '进项',
                    row.invoice_nature != null
                        ? (INVOICE_NATURE_TEXT[row.invoice_nature] ?? null)
                        : null,
                    row.invoice_purpose != null
                        ? (INVOICE_PURPOSE_TEXT[row.invoice_purpose] ?? null)
                        : null,
                    row.seller_name,
                    row.seller_tax_id,
                    row.buyer_name,
                    row.buyer_tax_id,
                    toCellValue(row.pretax_amount),
                    toCellValue(row.tax_amount),
                    toCellValue(row.total_amount),
                    row.is_tax_filed === 2 ? '已报税' : '未报税',
                    row.is_reimbursed === 2 ? '已报销' : '未报销',
                    row.is_corporate != null
                        ? (INVOICE_CORPORATE_TEXT[row.is_corporate] ?? null)
                        : null,
                    row.user_name,
                    row.create_time,
                    row.issuer,
                    row.remark,
                ];

                // 每条明细一行;无明细的发票占一行(明细列为空)
                const items =
                    row.items && row.items.length > 0 ? row.items : [{} as Record<string, unknown>];
                const startRow = currentRow;
                for (const item of items) {
                    sheet.addRow([
                        ...invoiceValues,
                        toCellValue(getItemValue(item, ['Name'])),
                        toCellValue(getItemValue(item, ['Specification', 'Spec'])),
                        toCellValue(getItemValue(item, ['Unit'])),
                        toCellValue(getItemValue(item, ['Quantity'])),
                        toCellValue(getItemValue(item, ['Price', 'UnitPrice'])),
                        toCellValue(getItemValue(item, ['Total', 'AmountWithoutTax'])),
                        toCellValue(getItemValue(item, ['TaxRate'])),
                        toCellValue(getItemValue(item, ['Tax', 'TaxAmount'])),
                    ]);
                    currentRow++;
                }

                // 多明细时,票面字段列纵向合并为一个单元格(值保留首行)
                if (items.length > 1) {
                    for (let col = 1; col <= INVOICE_COLUMN_COUNT; col++) {
                        sheet.mergeCells(startRow, col, currentRow - 1, col);
                    }
                }
            }

            const filename = `发票列表导出_${dayjs().format('YYYYMMDDHHmmss')}.xlsx`;
            const arrayBuffer = (await workbook.xlsx.writeBuffer()) as unknown as ArrayBuffer;
            this.logger.info('发票列表导出完成:', { count: rows.length, filename });

            return {
                result: 0,
                msg: 'success',
                file: { buffer: Buffer.from(arrayBuffer), filename },
            };
        } catch (error) {
            this.logger.error('发票列表导出失败:', error);
            return { result: 1, msg: '导出失败' };
        }
    }

    /**
     * 按查询条件导出发票原始文件ZIP(GET /invoice/exportFiles)
     * - 筛选条件与排序和Excel导出完全一致(开票日期、创建时间降序),zip内文件序号即该顺序
     * - 文件命名:序号_销售方名称_金额.扩展名,销售方名称清理文件名非法字符后截取前10字符,
     *   金额取价税合计原始值,扩展名取原始对象键(无扩展名时按MIME类型兜底)
     * - 通过 file_id 关联 minio_file 下载原始文件,有限并发下载;
     *   无关联原始文件的发票跳过并在日志记录
     *
     * @param dto 列表页查询条件
     */
    async exportFiles(dto: ExportInvoiceDto): Promise<ExportInvoiceResult> {
        try {
            const queryBuilder = this.invoiceRepository
                .createQueryBuilder('invoice')
                .leftJoin(MinioFile, 'file', 'file.relation_id = invoice.file_id')
                .select([
                    'invoice.file_id AS file_id',
                    'invoice.seller_name AS seller_name',
                    'invoice.total_amount AS total_amount',
                    "to_char(invoice.invoice_date, 'YYYY-MM-DD') AS invoice_date",
                    'file.object_name AS file_object_name',
                    'file.bucket AS file_bucket',
                    'file.mime_type AS file_mime_type',
                ])
                .where('invoice.status = :status', { status: CommonStatus.Normal });
            this.applyListFilters(queryBuilder, dto);

            // 排序与Excel导出一致,zip内文件序号(1起)即该顺序
            const rows = await queryBuilder
                .orderBy('invoice.invoice_date', 'DESC')
                .addOrderBy('invoice.seller_name', 'ASC')
                .addOrderBy('invoice.create_time', 'DESC')
                .getRawMany<InvoiceFileExportRow>();

            if (rows.length === 0) {
                return { result: 1, msg: '没有符合条件的发票' };
            }

            // 有限并发下载原始文件,p-limit + Promise.all 保持命名序号与查询顺序一致
            const limit = pLimit(FILE_DOWNLOAD_CONCURRENCY);
            const zip = new JSZip();
            let exportedCount = 0;
            let skippedCount = 0;
            await Promise.all(
                rows.map((row, index) =>
                    limit(async () => {
                        // 无关联原始文件的发票跳过(识别失败/仅结构化数据的发票)
                        if (!row.file_object_name) {
                            skippedCount++;
                            return;
                        }
                        // 单个文件下载失败仅跳过该文件,不中断整体导出
                        try {
                            const buffer = await getFileBuffer(
                                row.file_bucket || minioConfig.bucket,
                                row.file_object_name
                            );
                            zip.file(buildInvoiceFileName(row, index + 1), buffer);
                            exportedCount++;
                        } catch (fileError) {
                            skippedCount++;
                            this.logger.warn('发票原始文件下载失败,已跳过:', {
                                invoice_file_id: row.file_id,
                                object_name: row.file_object_name,
                                error: (fileError as Error).message,
                            });
                        }
                    })
                )
            );

            if (exportedCount === 0) {
                return { result: 1, msg: '没有可导出的发票原始文件' };
            }

            const filename = `发票原始文件导出_${dayjs().format('YYYYMMDDHHmmss')}.zip`;
            const zipBuffer = (await zip.generateAsync({
                type: 'nodebuffer',
                compression: 'DEFLATE',
            })) as Buffer;
            this.logger.info('发票原始文件导出完成:', {
                total: rows.length,
                exported: exportedCount,
                skipped: skippedCount,
                filename,
            });

            return {
                result: 0,
                msg: 'success',
                file: { buffer: zipBuffer, filename },
            };
        } catch (error) {
            this.logger.error('发票原始文件导出失败:', error);
            return { result: 1, msg: '导出失败' };
        }
    }

    /**
     * 查询未绑定支出费用单的实开进项发票列表(GET /invoice/unboundList)
     * - 只查正常状态(status=1)、进项方向(invoice_direction=1)且发票性质为实开(invoice_nature=1)的发票
     * - 未绑定:不存在状态正常(status=1)的支出费用单关联该发票,已作废费用单不占用发票
     * - 不分页,按创建时间降序返回全部轻量字段(不含 items 等大字段),供新建费用单时选择发票
     */
    async listUnbound(): Promise<UnboundInvoiceListResult> {
        try {
            const items = await this.invoiceRepository
                .createQueryBuilder('invoice')
                .select(INVOICE_LIST_SELECT)
                .leftJoin(User, 'uploader', 'uploader.user_id = invoice.user_id')
                .where('invoice.status = :status', { status: CommonStatus.Normal })
                .andWhere('invoice.invoice_direction = :invoiceDirection', {
                    invoiceDirection: InvoiceDirection.Input,
                })
                .andWhere('invoice.invoice_nature = :invoiceNature', { invoiceNature: 1 })
                // NOT EXISTS 过滤已被正常状态费用单关联的发票
                .andWhere((qb) => {
                    const subQuery = qb
                        .subQuery()
                        .select('1')
                        .from(Expense, 'expense')
                        .where('expense.invoice_id = invoice.invoice_id')
                        .andWhere('expense.status = :expenseStatus', { expenseStatus: 1 })
                        .getQuery();
                    return `NOT EXISTS (${subQuery})`;
                })
                .orderBy('invoice.create_time', 'DESC')
                .getRawMany<InvoiceListItem>();

            return { result: 0, msg: 'success', datas: { items } };
        } catch (error) {
            this.logger.error('查询未绑定进项发票列表失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    /**
     * 查询未绑定销售订单的销项发票列表(GET /invoice/unboundOrderList)
     * - 只查正常状态(status=1)且进销项方向为销项(invoice_direction=2)的发票
     * - 未绑定:不存在状态正常(status=1)的销售订单关联该发票,已停用订单不占用发票
     * - 不分页,按创建时间降序返回全部轻量字段,供销售订单关联销项发票时选择
     */
    async listUnboundOrder(): Promise<UnboundInvoiceListResult> {
        try {
            const items = await this.invoiceRepository
                .createQueryBuilder('invoice')
                .select(INVOICE_LIST_SELECT)
                .leftJoin(User, 'uploader', 'uploader.user_id = invoice.user_id')
                .where('invoice.status = :status', { status: CommonStatus.Normal })
                .andWhere('invoice.invoice_direction = :invoiceDirection', {
                    invoiceDirection: InvoiceDirection.Output,
                })
                // NOT EXISTS 过滤已被正常状态订单关联的发票
                .andWhere((qb) => {
                    const subQuery = qb
                        .subQuery()
                        .select('1')
                        .from(SalesOrder, 'order')
                        .where('order.invoice_id = invoice.invoice_id')
                        .andWhere('order.status = :orderStatus', { orderStatus: 1 })
                        .getQuery();
                    return `NOT EXISTS (${subQuery})`;
                })
                .orderBy('invoice.create_time', 'DESC')
                .getRawMany<InvoiceListItem>();

            return { result: 0, msg: 'success', datas: { items } };
        } catch (error) {
            this.logger.error('查询未绑定销项发票列表失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    /**
     * 查询发票详情(GET /invoice/detail)
     * - 只查正常状态(status=1),不存在或已作废返回「发票不存在」
     * - 返回全部票面字段与明细 items,排除 detail/raw_response/ocr_request_id/ocr_code
     * - 通过 file_id 关联 minio_file 生成原始发票文件预览地址 file_url
     *
     * @param dto 发票ID
     */
    async detail(dto: InvoiceIdDto): Promise<InvoiceDetailResult> {
        try {
            const row = await this.invoiceRepository
                .createQueryBuilder('invoice')
                .leftJoin(MinioFile, 'file', 'file.relation_id = invoice.file_id')
                .leftJoin(User, 'uploader', 'uploader.user_id = invoice.user_id')
                .select([
                    'invoice.invoice_id AS invoice_id',
                    'invoice.tag AS tag',
                    'invoice.user_id AS user_id',
                    'uploader.name AS user_name',
                    'invoice.file_id AS file_id',
                    'invoice.biz_type AS biz_type',
                    'invoice.biz_id AS biz_id',
                    'invoice.invoice_type AS invoice_type',
                    'invoice.sub_type AS sub_type',
                    'invoice.sub_type_desc AS sub_type_desc',
                    'invoice.page AS page',
                    'invoice.title AS title',
                    'invoice.invoice_code AS invoice_code',
                    'invoice.invoice_number AS invoice_number',
                    'invoice.invoice_date AS invoice_date',
                    'invoice.pretax_amount AS pretax_amount',
                    'invoice.tax_amount AS tax_amount',
                    'invoice.total_amount AS total_amount',
                    'invoice.total_amount_cn AS total_amount_cn',
                    'invoice.seller_name AS seller_name',
                    'invoice.seller_tax_id AS seller_tax_id',
                    'invoice.buyer_name AS buyer_name',
                    'invoice.buyer_tax_id AS buyer_tax_id',
                    'invoice.remark AS remark',
                    'invoice.issuer AS issuer',
                    'invoice.invoice_nature AS invoice_nature',
                    'invoice.invoice_purpose AS invoice_purpose',
                    'invoice.is_corporate AS is_corporate',
                    'invoice.invoice_direction AS invoice_direction',
                    'invoice.is_tax_filed AS is_tax_filed',
                    "to_char(invoice.tax_filed_time, 'YYYY-MM-DD HH24:MI:SS') AS tax_filed_time",
                    'invoice.tax_filed_by AS tax_filed_by',
                    'invoice.is_reimbursed AS is_reimbursed',
                    "to_char(invoice.reimbursed_time, 'YYYY-MM-DD HH24:MI:SS') AS reimbursed_time",
                    'invoice.reimbursed_by AS reimbursed_by',
                    'invoice.items AS items',
                    'invoice.status AS status',
                    'invoice.create_time AS create_time',
                    'invoice.update_time AS update_time',
                    'file.object_name AS file_object_name',
                ])
                .where('invoice.invoice_id = :invoiceId AND invoice.status = :status', {
                    invoiceId: dto.invoice_id,
                    status: CommonStatus.Normal,
                })
                .getRawOne();

            if (!row) {
                return { result: 1, msg: '发票不存在' };
            }

            // object_name 仅用于生成预览地址,不在响应中下发
            const { file_object_name, ...invoice } = row as Record<string, unknown> & {
                file_object_name: string | null;
            };
            const datas = {
                ...invoice,
                file_url: generateFileUrl(file_object_name ?? ''),
            } as InvoiceDetailData;

            return { result: 0, msg: 'success', datas };
        } catch (error) {
            this.logger.error('查询发票详情失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    /**
     * 编辑发票业务属性(POST /invoice/update)
     * - 可编辑字段仅限:对公转账标识、发票性质、发票用途、标签;
     *   OCR 识别出的票面字段(发票号码/金额/买卖方等)不可编辑
     * - 未提供的字段不修改;标签传空字符串清空,其余字段不可清空
     * - 发票性质与用途仅进项发票可设置(同上传规则,销项发票强制留空)
     * - 记录操作日志,含修改前后的字段值对比
     *
     * @param dto 发票ID、可编辑字段与操作人用户ID
     */
    async update(dto: UpdateInvoiceDto): Promise<InvoiceOpResult> {
        try {
            const invoice = await this.invoiceRepository.findOne({
                where: { invoice_id: dto.invoice_id, status: CommonStatus.Normal },
            });
            if (!invoice) {
                return { result: 1, msg: '发票不存在或已作废' };
            }

            // 组装更新内容:仅收集请求中明确提供的字段(数值字段传 null 视为未提供)
            const patch: QueryDeepPartialEntity<Invoice> = {};
            const oldValue: Record<string, unknown> = {};
            const newValue: Record<string, unknown> = {};

            if (dto.is_corporate != null) {
                patch.is_corporate = dto.is_corporate;
                oldValue.is_corporate = invoice.is_corporate;
                newValue.is_corporate = dto.is_corporate;
            }

            // 发票性质与用途仅进项发票可设置(销项发票不收集,同上传规则)
            if (dto.invoice_nature != null || dto.invoice_purpose != null) {
                if (invoice.invoice_direction === InvoiceDirection.Output) {
                    return { result: 1, msg: '销项发票不支持设置发票性质与用途' };
                }
                if (dto.invoice_nature != null) {
                    patch.invoice_nature = dto.invoice_nature;
                    oldValue.invoice_nature = invoice.invoice_nature;
                    newValue.invoice_nature = dto.invoice_nature;
                }
                if (dto.invoice_purpose != null) {
                    patch.invoice_purpose = dto.invoice_purpose;
                    oldValue.invoice_purpose = invoice.invoice_purpose;
                    newValue.invoice_purpose = dto.invoice_purpose;
                }
            }

            if (dto.tag !== undefined) {
                // 标签:去空格后为空字符串时清空
                const tag = (dto.tag ?? '').trim();
                patch.tag = tag === '' ? null : tag;
                oldValue.tag = invoice.tag;
                newValue.tag = patch.tag;
            }

            if (Object.keys(patch).length === 0) {
                return { result: 1, msg: '未指定任何要修改的字段' };
            }

            patch.update_time = new Date();
            await this.invoiceRepository.update({ invoice_id: dto.invoice_id }, patch);
            this.logger.info('发票编辑完成:', {
                invoice_id: dto.invoice_id,
                operator: dto.user_id,
                fields: Object.keys(newValue),
            });

            await recordOperation({
                operationType: 'INVOICE',
                operationCode: 'update_invoice',
                operationDesc: `编辑发票「${invoice.invoice_number}」业务属性(${Object.keys(newValue).join(',')})`,
                operatorId: dto.user_id,
                targetType: 'invoice',
                targetId: invoice.invoice_id,
                targetName: invoice.invoice_number,
                oldValue: JSON.stringify(oldValue),
                newValue: JSON.stringify(newValue),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('发票编辑失败:', error);
            await recordOperation({
                operationType: 'INVOICE',
                operationCode: 'update_invoice',
                operationDesc: '编辑发票业务属性失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetId: dto.invoice_id,
            });
            return { result: 1, msg: '编辑失败' };
        }
    }

    /**
     * 批量报税/取消报税(POST /invoice/taxFile)
     * - 先校验后更新:查询符合更新条件的发票,存在不符合条件的ID时整体拒绝,不做任何更新
     *   (不符合条件:发票不存在/已作废,或已处于目标报税状态)
     * - 报税只允许操作未报税(1)的发票;取消报税只允许操作已报税(2)的发票
     * - 报税:写入报税时间与操作人;取消报税:同时清空报税时间与操作人
     * - 校验与更新之间状态被并发修改时,更新条件兜底过滤,updated_count 为实际变更条数
     *
     * @param dto 发票ID列表、目标报税状态与操作人用户ID
     */
    async taxFile(dto: TaxFileInvoiceDto): Promise<TaxFileInvoiceResult> {
        try {
            const isFiled = dto.is_tax_filed === 2;

            // 1. 先查询符合更新条件的发票(存在、未作废、进项发票、当前状态与目标相反)
            //    报税仅适用于进项发票,勾选含销项发票时整批拒绝
            const validInvoices = await this.invoiceRepository.find({
                where: {
                    invoice_id: In(dto.invoice_ids),
                    status: CommonStatus.Normal,
                    invoice_direction: InvoiceDirection.Input,
                    is_tax_filed: isFiled ? 1 : 2,
                },
                select: ['invoice_id', 'invoice_number'],
            });
            const validIds = new Set(validInvoices.map((inv) => inv.invoice_id));

            // 2. 存在不符合条件的ID:整体拒绝并返回错误信息,不做任何更新
            const invalidIds = dto.invoice_ids.filter((id) => !validIds.has(id));
            const invalidNumbers = validInvoices.map((inv) => inv.invoice_number).join(',');
            if (invalidIds.length > 0) {
                // 错误信息最多展示5个ID,超出时以数量提示
                const suffix = invalidIds.length > 5 ? ` 等${invalidIds.length}条` : '';
                this.logger.warn('发票报税操作被拒绝,存在不符合条件的发票:', {
                    is_tax_filed: dto.is_tax_filed,
                    operator: dto.user_id,
                    invalid_ids: invalidIds,
                });
                return {
                    result: 1,
                    msg: `以下发票不符合${isFiled ? '报税' : '取消报税'}条件(不存在/已作废或状态已符合):${invalidNumbers}${suffix}`,
                };
            }

            // 3. 全部符合条件后执行批量更新
            const now = new Date();
            // 更新条件限定进项方向与当前状态为目标状态的相反值,兜底过滤校验后并发变更的数据
            const updateResult = await this.invoiceRepository.update(
                {
                    invoice_id: In(dto.invoice_ids),
                    status: CommonStatus.Normal,
                    invoice_direction: InvoiceDirection.Input,
                    is_tax_filed: isFiled ? 1 : 2,
                },
                {
                    is_tax_filed: dto.is_tax_filed,
                    tax_filed_time: isFiled ? now : null,
                    tax_filed_by: isFiled ? dto.user_id : null,
                    update_time: now,
                }
            );
            this.logger.info('发票报税操作完成:', {
                invoice_ids: dto.invoice_ids,
                is_tax_filed: dto.is_tax_filed,
                operator: dto.user_id,
                updated: updateResult.affected ?? 0,
            });

            await recordOperation({
                operationType: 'INVOICE',
                operationCode: isFiled ? 'tax_file_invoice' : 'cancel_tax_file_invoice',
                operationDesc: `批量${isFiled ? '报税' : '取消报税'} ${dto.invoice_ids.length} 张发票`,
                operatorId: dto.user_id,
                targetType: 'invoice',
                targetId: dto.invoice_ids.length === 1 ? dto.invoice_ids[0] : null,
                attachData: { invoice_ids: dto.invoice_ids },
            });
            return {
                result: 0,
                msg: 'success',
                datas: { updated_count: updateResult.affected ?? 0 },
            };
        } catch (error) {
            this.logger.error('发票报税操作失败:', error);
            await recordOperation({
                operationType: 'INVOICE',
                operationCode:
                    dto.is_tax_filed === 2 ? 'tax_file_invoice' : 'cancel_tax_file_invoice',
                operationDesc: '批量报税操作失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                attachData: { invoice_ids: dto.invoice_ids },
            });
            return { result: 1, msg: '操作失败' };
        }
    }

    /**
     * 批量报销/取消报销(POST /invoice/reimburse)
     * - 先校验后更新:查询符合更新条件的发票,存在不符合条件的ID时整体拒绝,不做任何更新
     *   (不符合条件:发票不存在/已作废,或已处于目标报销状态)
     * - 报销只允许操作未报销(1)的发票;取消报销只允许操作已报销(2)的发票
     * - 对公转账发票(is_corporate=2)无需报销:报销动作整批拒绝,取消报销不受限
     * - 报销:写入报销时间与操作人;取消报销:同时清空报销时间与操作人
     * - 校验与更新之间状态被并发修改时,更新条件兜底过滤,updated_count 为实际变更条数
     *
     * @param dto 发票ID列表、目标报销状态与操作人用户ID
     */
    async reimburse(dto: ReimburseInvoiceDto): Promise<ReimburseInvoiceResult> {
        try {
            const isReimbursed = dto.is_reimbursed === 2;

            // 0. 对公转账发票无需报销:报销动作勾选含对公发票时整批拒绝(取消报销不受限)
            if (isReimbursed) {
                const corporateInvoices = await this.invoiceRepository.find({
                    where: {
                        invoice_id: In(dto.invoice_ids),
                        status: CommonStatus.Normal,
                        is_corporate: 2,
                    },
                    select: ['invoice_number'],
                });
                if (corporateInvoices.length > 0) {
                    const corporateNumbers = corporateInvoices
                        .map((inv) => inv.invoice_number)
                        .join(',');
                    const suffix =
                        corporateInvoices.length > 5 ? ` 等${corporateInvoices.length}条` : '';
                    this.logger.warn('发票报销操作被拒绝,包含对公转账发票:', {
                        operator: dto.user_id,
                        invoice_numbers: corporateNumbers,
                    });
                    return {
                        result: 1,
                        msg: `对公转账发票无需报销:${corporateNumbers}${suffix}`,
                    };
                }
            }

            // 1. 先查询符合更新条件的发票(存在、未作废、进项发票、当前状态与目标相反)
            //    报销仅适用于进项发票,勾选含销项发票时整批拒绝
            const validInvoices = await this.invoiceRepository.find({
                where: {
                    invoice_id: In(dto.invoice_ids),
                    status: CommonStatus.Normal,
                    invoice_direction: InvoiceDirection.Input,
                    is_reimbursed: isReimbursed ? 1 : 2,
                },
                select: ['invoice_id', 'invoice_number'],
            });
            const validIds = new Set(validInvoices.map((inv) => inv.invoice_id));

            // 2. 存在不符合条件的ID:整体拒绝并返回错误信息,不做任何更新
            const invalidIds = dto.invoice_ids.filter((id) => !validIds.has(id));
            const invalidNumbers = validInvoices.map((inv) => inv.invoice_number).join(',');
            if (invalidIds.length > 0) {
                // 错误信息最多展示5个ID,超出时以数量提示
                const suffix = invalidIds.length > 5 ? ` 等${invalidIds.length}条` : '';
                this.logger.warn('发票报销操作被拒绝,存在不符合条件的发票:', {
                    is_reimbursed: dto.is_reimbursed,
                    operator: dto.user_id,
                    invalid_ids: invalidIds,
                });
                return {
                    result: 1,
                    msg: `以下发票不符合${isReimbursed ? '报销' : '取消报销'}条件(不存在/已作废或状态已符合):${invalidNumbers}${suffix}`,
                };
            }

            // 3. 全部符合条件后执行批量更新
            const now = new Date();
            // 更新条件限定进项方向与当前状态为目标状态的相反值,兜底过滤校验后并发变更的数据;
            // 报销动作额外限定非对公发票,兜底过滤校验后被并发标记为对公的数据
            const updateResult = await this.invoiceRepository.update(
                {
                    invoice_id: In(dto.invoice_ids),
                    status: CommonStatus.Normal,
                    invoice_direction: InvoiceDirection.Input,
                    is_reimbursed: isReimbursed ? 1 : 2,
                    ...(isReimbursed ? { is_corporate: 1 } : {}),
                },
                {
                    is_reimbursed: dto.is_reimbursed,
                    reimbursed_time: isReimbursed ? now : null,
                    reimbursed_by: isReimbursed ? dto.user_id : null,
                    update_time: now,
                }
            );
            this.logger.info('发票报销操作完成:', {
                invoice_ids: dto.invoice_ids,
                is_reimbursed: dto.is_reimbursed,
                operator: dto.user_id,
                updated: updateResult.affected ?? 0,
            });

            await recordOperation({
                operationType: 'INVOICE',
                operationCode: isReimbursed ? 'reimburse_invoice' : 'cancel_reimburse_invoice',
                operationDesc: `批量${isReimbursed ? '报销' : '取消报销'} ${dto.invoice_ids.length} 张发票`,
                operatorId: dto.user_id,
                targetType: 'invoice',
                targetId: dto.invoice_ids.length === 1 ? dto.invoice_ids[0] : null,
                attachData: { invoice_ids: dto.invoice_ids },
            });
            return {
                result: 0,
                msg: 'success',
                datas: { updated_count: updateResult.affected ?? 0 },
            };
        } catch (error) {
            this.logger.error('发票报销操作失败:', error);
            await recordOperation({
                operationType: 'INVOICE',
                operationCode:
                    dto.is_reimbursed === 2 ? 'reimburse_invoice' : 'cancel_reimburse_invoice',
                operationDesc: '批量报销操作失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                attachData: { invoice_ids: dto.invoice_ids },
            });
            return { result: 1, msg: '操作失败' };
        }
    }

    /**
     * 删除发票(POST /invoice/delete)
     * - 软删除:status 置为2(作废),列表/详情等查询均只查正常状态,删除后不再展示
     * - 已被正常状态支出费用单关联的发票不允许删除(1:1占用),需先删除费用单释放
     *
     * @param dto 发票ID
     */
    async delete(dto: InvoiceIdDto): Promise<InvoiceOpResult> {
        try {
            const invoice = await this.invoiceRepository.findOne({
                where: { invoice_id: dto.invoice_id, status: CommonStatus.Normal },
            });
            if (!invoice) {
                return { result: 1, msg: '发票不存在或已作废' };
            }

            // 已被正常状态费用单关联:拒绝删除,提示费用单编号
            const bound = await this.expenseRepository.findOne({
                where: { invoice_id: dto.invoice_id, status: CommonStatus.Normal },
                select: ['expense_no'],
            });
            if (bound) {
                return {
                    result: 1,
                    msg: '该发票已被支出费用单关联,费用单编号:' + bound.expense_no,
                };
            }

            // 已被正常状态销售订单关联:拒绝删除,提示订单编号(销项发票场景)
            const boundOrder = await this.salesOrderRepository.findOne({
                where: { invoice_id: dto.invoice_id, status: CommonStatus.Normal },
                select: ['order_no'],
            });
            if (boundOrder) {
                return {
                    result: 1,
                    msg: '该发票已被销售订单关联,订单编号:' + boundOrder.order_no,
                };
            }

            await this.invoiceRepository.update(
                { invoice_id: dto.invoice_id },
                { status: CommonStatus.Disabled, update_time: new Date() }
            );
            this.logger.info('发票删除完成:', { invoice_id: dto.invoice_id });

            await recordOperation({
                operationType: 'INVOICE',
                operationCode: 'delete_invoice',
                operationDesc: `删除发票「${invoice.invoice_number}」`,
                targetType: 'invoice',
                targetId: invoice.invoice_id,
                targetName: invoice.invoice_number,
                oldValue: JSON.stringify({
                    invoice_number: invoice.invoice_number,
                    total_amount: invoice.total_amount,
                    seller_name: invoice.seller_name,
                    status: invoice.status,
                }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('发票删除失败:', error);
            await recordOperation({
                operationType: 'INVOICE',
                operationCode: 'delete_invoice',
                operationDesc: '删除发票失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                targetId: dto.invoice_id,
            });
            return { result: 1, msg: '删除失败' };
        }
    }
}
