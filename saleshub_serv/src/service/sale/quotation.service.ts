import dayjs from 'dayjs';
import { EntityManager } from 'typeorm';
import { v7 } from 'uuid';
import { AppDataSource } from '../../config/database.config';
import { SalesOrder } from '../../entity/salesOrder.entity';
import { Customer } from '../../entity/customer.entity';
import { Quotation, QuotationItem } from '../../entity/quotation.entity';
import {
    CreateQuotationDto,
    ListQuotationDto,
    QuotationItemDto,
    QuoteIdDto,
    UpdateQuotationDto,
    UpdateQuoteBizStatusDto,
} from '../../dto/quotation.dto';
import { getLogger } from '../../utils/logger.util';
import { BusinessError } from '../../utils/error.util';
import { generateOrderNo } from '../finace/salesOrder.service';
import { fileService } from '../file.service';
import { recordOperation } from '../log';
import { generateQuotePdfBuffer, renderQuoteHtml } from './quotationPdf';
import { CommonStatus } from '../../interfaces/common.enum';
import { QuotationBizStatus } from '../../interfaces/quotation.enum';
import { OrderStatus, PayStatus } from '../../interfaces/salesOrder.enum';

/** 报价有效期默认天数 */
const DEFAULT_VALID_DAYS = 15;

/** 新建响应 */
interface QuoteCreateResult {
    result: number;
    msg: string;
    datas?: { quote_id: string; quote_no: string; total_amount: string };
}

/** 修改/删除/状态变更响应(datas 仅成交时返回生成订单信息) */
interface QuoteOpResult {
    result: number;
    msg: string;
    datas?: {
        order_id?: string;
        order_no?: string;
        /** true=本次新生成订单,false=关联既有订单 */
        order_created?: boolean;
    };
}

/** 列表条目 */
interface QuoteListItem {
    quote_id: string;
    quote_no: string;
    customer_name: string;
    contact_name: string;
    contact_phone: string;
    quote_date: string;
    valid_days: number;
    total_amount: string;
    biz_status: number;
    create_time: string;
}

/** 列表响应 */
interface QuoteListResult {
    result: number;
    msg: string;
    datas?: { total: number; items: QuoteListItem[] };
}

/** 详情数据(含明细行) */
interface QuoteDetailData extends Omit<QuoteListItem, 'create_time'> {
    user_id: string;
    customer_id: string;
    customer_address: string | null;
    delivery_note: string | null;
    invoice_note: string | null;
    create_time: string;
    update_time: string;
    items: QuotationItem[];
}

/** 详情响应 */
interface QuoteDetailResult {
    result: number;
    msg: string;
    datas?: QuoteDetailData;
}

/** PDF预览/下载响应 */
interface QuotePdfResult {
    result: number;
    msg: string;
    datas?: { url: string; file_name: string };
}

export class QuotationService {
    private quotationRepository = AppDataSource.getRepository(Quotation);
    private quotationItemRepository = AppDataSource.getRepository(QuotationItem);
    private customerRepository = AppDataSource.getRepository(Customer);
    private orderRepository = AppDataSource.getRepository(SalesOrder);
    private logger = getLogger('QUOTE_SERV');

    /**
     * 新建报价单(POST /quote/create)
     * - 编号 BJ+8位日期+3位当日递增 在事务内生成
     * - 客户信息从客户档案带出快照,档案后续变更不影响本单
     * - 行金额与总金额由服务端按 数量×单价 自动计算,业务状态初始为 1-已报价
     *
     * @param dto 新建参数
     */
    async create(dto: CreateQuotationDto): Promise<QuoteCreateResult> {
        try {
            // 1. 校验客户档案存在且正常
            const customer = await this.customerRepository.findOne({
                where: { customer_id: dto.customer_id, status: CommonStatus.Normal },
            });
            if (!customer) {
                return { result: 1, msg: '客户档案不存在或已停用' };
            }

            const saved = await AppDataSource.transaction(async (manager) => {
                const quoteNo = await this.generateQuoteNo(manager);
                const now = new Date();
                const quote = manager.create(Quotation, {
                    quote_id: v7().replace(/-/g, ''),
                    quote_no: quoteNo,
                    user_id: dto.user_id,
                    customer_id: customer.customer_id,
                    customer_name: customer.customer_name,
                    customer_address: customer.address,
                    contact_name: customer.contact_name,
                    contact_phone: customer.contact_phone,
                    quote_date: new Date(`${dto.quote_date}T00:00:00`),
                    delivery_note: dto.delivery_note ?? null,
                    invoice_note: dto.invoice_note ?? null,
                    valid_days: dto.valid_days ?? DEFAULT_VALID_DAYS,
                    total_amount: this.calcTotalAmount(dto.items),
                    biz_status: QuotationBizStatus.Quoted,
                    status: CommonStatus.Normal,
                    create_time: now,
                    update_time: now,
                });
                await manager.save(quote);
                await manager.save(this.buildItemEntities(manager, quote.quote_id, dto.items));

                this.logger.info('报价单新建完成:', {
                    quote_id: quote.quote_id,
                    quote_no: quote.quote_no,
                    total_amount: quote.total_amount,
                });
                return quote;
            });

            await recordOperation({
                operationType: 'QUOTE',
                operationCode: 'create_quote',
                operationDesc: `新建报价单「${saved.quote_no}」`,
                operatorId: dto.user_id,
                targetType: 'quotation',
                targetId: saved.quote_id,
                targetName: saved.quote_no,
                newValue: JSON.stringify({
                    quote_no: saved.quote_no,
                    customer_name: saved.customer_name,
                    total_amount: saved.total_amount,
                    quote_date: dto.quote_date,
                }),
            });
            return {
                result: 0,
                msg: '创建成功',
                datas: {
                    quote_id: saved.quote_id,
                    quote_no: saved.quote_no,
                    total_amount: saved.total_amount,
                },
            };
        } catch (error) {
            this.logger.error('报价单新建失败:', error);
            await recordOperation({
                operationType: 'QUOTE',
                operationCode: 'create_quote',
                operationDesc: '新建报价单失败',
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
     * 修改报价单(POST /quote/update)
     * - 仅正常状态报价单可修改;编号与创建人不可改
     * - 已成交(biz_status=2)的报价单锁定明细/客户/报价日期,仅允许修改说明类字段
     * - items 传入时整单替换明细(旧行软删并写入新行),总金额随之重算
     * - 换客户时重新校验档案并带出新的客户快照
     *
     * @param dto 修改参数(user_id/quote_id 必填,其余可选)
     */
    async update(dto: UpdateQuotationDto): Promise<QuoteOpResult> {
        try {
            // 1. 校验报价单存在
            const quote = await this.quotationRepository.findOne({
                where: { quote_id: dto.quote_id, status: CommonStatus.Normal },
            });
            if (!quote) {
                return { result: 1, msg: '报价单不存在或已停用' };
            }

            // 2. 成交后锁定明细/客户/报价日期
            const locksDetail =
                dto.items !== undefined ||
                dto.customer_id !== undefined ||
                dto.quote_date !== undefined;
            if (quote.biz_status === QuotationBizStatus.Success && locksDetail) {
                return { result: 1, msg: '已成交报价单不可修改明细、客户或报价日期' };
            }

            // 3. 换客户时重新校验档案并带出快照
            let customerSnapshot: {
                customer_id: string;
                customer_name: string;
                customer_address: string | null;
                contact_name: string;
                contact_phone: string;
            } | null = null;
            if (dto.customer_id !== undefined) {
                const customer = await this.customerRepository.findOne({
                    where: { customer_id: dto.customer_id, status: CommonStatus.Normal },
                });
                if (!customer) {
                    return { result: 1, msg: '客户档案不存在或已停用' };
                }
                customerSnapshot = {
                    customer_id: customer.customer_id,
                    customer_name: customer.customer_name,
                    customer_address: customer.address,
                    contact_name: customer.contact_name,
                    contact_phone: customer.contact_phone,
                };
            }

            // 4. 组装主表更新;明细传入时整单替换并重算总金额
            const hasItems = dto.items !== undefined;
            const newDate = dto.quote_date
                ? new Date(`${dto.quote_date}T00:00:00`)
                : quote.quote_date;
            const quoteUpdate = {
                customer_id: customerSnapshot?.customer_id ?? quote.customer_id,
                customer_name: customerSnapshot?.customer_name ?? quote.customer_name,
                customer_address: customerSnapshot?.customer_address ?? quote.customer_address,
                contact_name: customerSnapshot?.contact_name ?? quote.contact_name,
                contact_phone: customerSnapshot?.contact_phone ?? quote.contact_phone,
                quote_date: newDate,
                delivery_note: dto.delivery_note ?? quote.delivery_note,
                invoice_note: dto.invoice_note ?? quote.invoice_note,
                valid_days: dto.valid_days ?? quote.valid_days,
                total_amount: hasItems ? this.calcTotalAmount(dto.items!) : quote.total_amount,
                update_time: new Date(),
            };

            await AppDataSource.transaction(async (manager) => {
                await manager.update(Quotation, { quote_id: quote.quote_id }, quoteUpdate);
                if (hasItems) {
                    // 旧行软删,再写入新行,保持明细历史可追溯
                    await manager.update(
                        QuotationItem,
                        { quote_id: quote.quote_id, status: CommonStatus.Normal },
                        { status: CommonStatus.Disabled, update_time: new Date() }
                    );
                    await manager.save(this.buildItemEntities(manager, quote.quote_id, dto.items!));
                }
            });
            this.logger.info('报价单修改完成:', { quote_id: dto.quote_id });

            await recordOperation({
                operationType: 'QUOTE',
                operationCode: 'update_quote',
                operationDesc: `修改报价单「${quote.quote_no}」`,
                operatorId: dto.user_id,
                targetType: 'quotation',
                targetId: quote.quote_id,
                targetName: quote.quote_no,
                oldValue: JSON.stringify({
                    customer_name: quote.customer_name,
                    total_amount: quote.total_amount,
                    quote_date: quote.quote_date,
                    delivery_note: quote.delivery_note,
                    invoice_note: quote.invoice_note,
                    valid_days: quote.valid_days,
                }),
                newValue: JSON.stringify({
                    customer_name: quoteUpdate.customer_name,
                    total_amount: quoteUpdate.total_amount,
                    quote_date: dto.quote_date ?? quote.quote_date,
                    delivery_note: quoteUpdate.delivery_note,
                    invoice_note: quoteUpdate.invoice_note,
                    valid_days: quoteUpdate.valid_days,
                    items_replaced: hasItems,
                }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('报价单修改失败:', error);
            await recordOperation({
                operationType: 'QUOTE',
                operationCode: 'update_quote',
                operationDesc: '修改报价单失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetId: dto.quote_id,
            });
            return { result: 1, msg: '修改失败' };
        }
    }

    /**
     * 分页查询报价单列表(GET /quote/list)
     * - 只查正常状态(status=1)
     * - 支持筛选:业务状态(已报价/成交/未成交)、关键字(编号/客户名称模糊)
     * - 按创建时间降序
     *
     * @param dto 分页与筛选参数
     */
    async list(dto: ListQuotationDto): Promise<QuoteListResult> {
        try {
            const queryBuilder = this.quotationRepository
                .createQueryBuilder('quote')
                .select([
                    'quote.quote_id AS quote_id',
                    'quote.quote_no AS quote_no',
                    'quote.customer_name AS customer_name',
                    'quote.contact_name AS contact_name',
                    'quote.contact_phone AS contact_phone',
                    "to_char(quote.quote_date, 'YYYY-MM-DD') AS quote_date",
                    'quote.valid_days AS valid_days',
                    'quote.total_amount AS total_amount',
                    'quote.biz_status AS biz_status',
                    "to_char(quote.create_time, 'YYYY-MM-DD HH24:MI:SS') AS create_time",
                ])
                .where('quote.status = :status', { status: CommonStatus.Normal });

            if (dto.biz_status) {
                queryBuilder.andWhere('quote.biz_status = :bizStatus', {
                    bizStatus: dto.biz_status,
                });
            }
            if (dto.keyword) {
                queryBuilder.andWhere(
                    '(quote.quote_no LIKE :keyword OR quote.customer_name LIKE :keyword)',
                    {
                        keyword: `%${dto.keyword}%`,
                    }
                );
            }

            const start = (dto.pageIndex - 1) * dto.pageSize;
            const total = await queryBuilder.getCount();
            const items = await queryBuilder
                .orderBy('quote.create_time', 'DESC')
                .limit(dto.pageSize)
                .offset(start)
                .getRawMany<QuoteListItem>();

            return { result: 0, msg: 'success', datas: { total, items } };
        } catch (error) {
            this.logger.error('查询报价单列表失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    /**
     * 查询报价单详情(GET /quote/detail)
     * - 只查正常状态(status=1),不存在或已停用返回「报价单不存在」
     * - 返回主表全部业务字段及正常明细行(按排序号升序)
     *
     * @param dto 报价单ID
     */
    async detail(dto: QuoteIdDto): Promise<QuoteDetailResult> {
        try {
            const row = await this.quotationRepository
                .createQueryBuilder('quote')
                .select([
                    'quote.quote_id AS quote_id',
                    'quote.quote_no AS quote_no',
                    'quote.user_id AS user_id',
                    'quote.customer_id AS customer_id',
                    'quote.customer_name AS customer_name',
                    'quote.customer_address AS customer_address',
                    'quote.contact_name AS contact_name',
                    'quote.contact_phone AS contact_phone',
                    "to_char(quote.quote_date, 'YYYY-MM-DD') AS quote_date",
                    'quote.delivery_note AS delivery_note',
                    'quote.invoice_note AS invoice_note',
                    'quote.valid_days AS valid_days',
                    'quote.total_amount AS total_amount',
                    'quote.biz_status AS biz_status',
                    "to_char(quote.create_time, 'YYYY-MM-DD HH24:MI:SS') AS create_time",
                    "to_char(quote.update_time, 'YYYY-MM-DD HH24:MI:SS') AS update_time",
                ])
                .where('quote.quote_id = :quoteId AND quote.status = :status', {
                    quoteId: dto.quote_id,
                    status: CommonStatus.Normal,
                })
                .getRawOne<QuoteDetailData>();

            if (!row) {
                return { result: 1, msg: '报价单不存在' };
            }

            const items = await this.quotationItemRepository.find({
                where: { quote_id: dto.quote_id, status: CommonStatus.Normal },
                order: { sort_order: 'ASC' },
            });

            return { result: 0, msg: 'success', datas: { ...row, items } };
        } catch (error) {
            this.logger.error('查询报价单详情失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    /**
     * 删除报价单(POST /quote/delete)
     * - 软删除:status 置为2(停用),不再出现在列表/详情中
     * - 已成交的报价单删除后,其生成的销售订单保留不受影响
     *
     * @param dto 报价单ID
     */
    async delete(dto: QuoteIdDto): Promise<QuoteOpResult> {
        try {
            const quote = await this.quotationRepository.findOne({
                where: { quote_id: dto.quote_id, status: CommonStatus.Normal },
            });
            if (!quote) {
                return { result: 1, msg: '报价单不存在或已停用' };
            }

            await this.quotationRepository.update(
                { quote_id: dto.quote_id },
                { status: CommonStatus.Disabled, update_time: new Date() }
            );
            this.logger.info('报价单删除完成:', {
                quote_id: dto.quote_id,
                quote_no: quote.quote_no,
            });

            await recordOperation({
                operationType: 'QUOTE',
                operationCode: 'delete_quote',
                operationDesc: `删除报价单「${quote.quote_no}」`,
                targetType: 'quotation',
                targetId: quote.quote_id,
                targetName: quote.quote_no,
                oldValue: JSON.stringify({
                    quote_no: quote.quote_no,
                    customer_name: quote.customer_name,
                    total_amount: quote.total_amount,
                    biz_status: quote.biz_status,
                }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('报价单删除失败:', error);
            await recordOperation({
                operationType: 'QUOTE',
                operationCode: 'delete_quote',
                operationDesc: '删除报价单失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                targetId: dto.quote_id,
            });
            return { result: 1, msg: '删除失败' };
        }
    }

    /**
     * 报价单业务状态变更(POST /quote/updateStatus)
     * - 状态可在 已报价/成交/未成交 间自由切换,传入相同状态幂等成功
     * - 标记成交(2)时自动生成销售订单(编号复用订单编号生成逻辑):
     *   客户字段取报价单快照(档案ID/名称/联系人/联系方式/联系地址),金额=报价总金额,
     *   创建人=操作人,交货日期留空待订单侧维护,备注带入报价说明与来源单号
     * - 幂等保证:同一报价单只生成一张订单;状态改回后订单保留不删,
     *   再次成交直接关联既有订单并提示;成交状态但订单缺失时自动补建
     *
     * @param dto 报价单ID、目标状态与成交时的订单名称
     */
    async updateBizStatus(dto: UpdateQuoteBizStatusDto): Promise<QuoteOpResult> {
        try {
            const quote = await this.quotationRepository.findOne({
                where: { quote_id: dto.quote_id, status: CommonStatus.Normal },
            });
            if (!quote) {
                return { result: 1, msg: '报价单不存在或已停用' };
            }

            // 非成交状态:重复设置幂等成功
            if (
                quote.biz_status === dto.biz_status &&
                dto.biz_status !== QuotationBizStatus.Success
            ) {
                return { result: 0, msg: 'success' };
            }

            if (dto.biz_status === QuotationBizStatus.Success) {
                return await this.markQuoteSuccess(quote, dto);
            }

            // 改为已报价/未成交:仅更新状态,已生成订单保留不删
            await this.quotationRepository.update(
                { quote_id: quote.quote_id },
                { biz_status: dto.biz_status, update_time: new Date() }
            );
            this.logger.info('报价单状态变更完成:', {
                quote_id: quote.quote_id,
                biz_status: dto.biz_status,
            });

            await recordOperation({
                operationType: 'QUOTE',
                operationCode: 'update_quote_status',
                operationDesc: `报价单「${quote.quote_no}」状态变更为${dto.biz_status}`,
                operatorId: dto.user_id,
                targetType: 'quotation',
                targetId: quote.quote_id,
                targetName: quote.quote_no,
                oldValue: JSON.stringify({ biz_status: quote.biz_status }),
                newValue: JSON.stringify({ biz_status: dto.biz_status }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('报价单状态变更失败:', error);
            await recordOperation({
                operationType: 'QUOTE',
                operationCode: 'update_quote_status',
                operationDesc: '报价单状态变更失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                operatorId: dto.user_id,
                targetId: dto.quote_id,
            });
            if (error instanceof BusinessError) {
                return { result: 1, msg: error.message };
            }
            return { result: 1, msg: '操作失败' };
        }
    }

    /**
     * 报价单PDF预览/下载(GET /quote/pdf)
     * - 按报价单模板版式实时渲染 PDF 并上传 MinIO,返回预览地址与文件名
     * - 报价单编辑后再次预览即得到最新内容;文件经 SHA-256 去重,内容不变不重复占用存储
     *
     * @param dto 报价单ID
     */
    async previewPdf(dto: QuoteIdDto): Promise<QuotePdfResult> {
        try {
            const detail = await this.detail(dto);
            if (detail.result !== 0 || !detail.datas) {
                return { result: 1, msg: detail.msg };
            }
            const data = detail.datas;

            const html = renderQuoteHtml({
                quote_no: data.quote_no,
                customer_name: data.customer_name,
                customer_address: data.customer_address,
                contact_name: data.contact_name,
                contact_phone: data.contact_phone,
                quote_date: data.quote_date,
                delivery_note: data.delivery_note,
                invoice_note: data.invoice_note,
                valid_days: data.valid_days,
                total_amount: data.total_amount,
                items: data.items.map((item) => ({
                    product_name: item.product_name,
                    spec1: item.spec1,
                    spec2: item.spec2,
                    unit: item.unit,
                    quantity: item.quantity,
                    price: item.price,
                    amount: item.amount,
                    remark: item.remark,
                })),
            });
            const buffer = await generateQuotePdfBuffer(html);
            const fileName = `${data.quote_no}_${data.customer_name}.pdf`;

            const upload = await fileService.upload({
                buffer,
                originalname: fileName,
                mimetype: 'application/pdf',
                size: buffer.length,
            });
            if (upload.result !== 0 || !upload.datas) {
                return { result: 1, msg: 'PDF生成失败' };
            }

            // 记录最近一次生成的PDF文件,便于追溯
            await this.quotationRepository.update(
                { quote_id: dto.quote_id },
                { pdf_file_id: upload.datas.relation_id, update_time: new Date() }
            );
            this.logger.info('报价单PDF生成完成:', {
                quote_id: dto.quote_id,
                quote_no: data.quote_no,
            });

            return {
                result: 0,
                msg: 'success',
                datas: { url: upload.datas.url, file_name: fileName },
            };
        } catch (error) {
            this.logger.error('报价单PDF生成失败:', error);
            return { result: 1, msg: 'PDF生成失败' };
        }
    }

    /**
     * 成交流程:生成(或关联)销售订单并把报价单置为成交
     * - 已有正常订单 → 直接关联并提示,不重复生成(order_created=false)
     * - 无订单 → 事务内生成订单 + 报价单置成交(order_created=true)
     *
     * @param quote 已校验存在的报价单
     * @param dto 状态变更参数(含操作人与可选订单名称)
     */
    private async markQuoteSuccess(
        quote: Quotation,
        dto: UpdateQuoteBizStatusDto
    ): Promise<QuoteOpResult> {
        // 1. 幂等:已有正常订单则直接关联
        const existing = await this.orderRepository.findOne({
            where: { quote_id: quote.quote_id, status: CommonStatus.Normal },
            select: ['order_id', 'order_no'],
        });
        if (existing) {
            if (quote.biz_status !== QuotationBizStatus.Success) {
                // 状态曾被改回,现重新成交:恢复成交状态即可
                await this.quotationRepository.update(
                    { quote_id: quote.quote_id },
                    { biz_status: QuotationBizStatus.Success, update_time: new Date() }
                );
                await recordOperation({
                    operationType: 'QUOTE',
                    operationCode: 'update_quote_status',
                    operationDesc: `报价单「${quote.quote_no}」重新成交,关联既有订单「${existing.order_no}」`,
                    operatorId: dto.user_id,
                    targetType: 'quotation',
                    targetId: quote.quote_id,
                    targetName: quote.quote_no,
                    newValue: JSON.stringify({ biz_status: QuotationBizStatus.Success }),
                });
            }
            return {
                result: 0,
                msg: `该报价单已生成销售订单「${existing.order_no}」`,
                datas: {
                    order_id: existing.order_id,
                    order_no: existing.order_no,
                    order_created: false,
                },
            };
        }

        // 2. 生成订单 + 报价单置成交,同一事务保证一致
        const orderTitle = (dto.order_title ?? '').trim() || `${quote.customer_name}-销售订单`;
        const order = await AppDataSource.transaction(async (manager) => {
            const orderNo = await generateOrderNo(manager);
            const now = new Date();
            const created = manager.create(SalesOrder, {
                order_id: v7().replace(/-/g, ''),
                order_no: orderNo,
                order_title: orderTitle,
                user_id: dto.user_id,
                customer_id: quote.customer_id,
                customer_name: quote.customer_name,
                contact_name: quote.contact_name,
                contact_phone: quote.contact_phone,
                contact_address: quote.customer_address,
                amount: quote.total_amount,
                received_amount: '0.00',
                pay_status: PayStatus.Unpaid,
                delivery_date: null,
                order_status: OrderStatus.PendingDelivery,
                remark: this.composeOrderRemark(quote),
                quote_id: quote.quote_id,
                status: CommonStatus.Normal,
                create_time: now,
                update_time: now,
            });
            await manager.save(created);
            await manager.update(
                Quotation,
                { quote_id: quote.quote_id },
                { biz_status: QuotationBizStatus.Success, update_time: now }
            );

            this.logger.info('报价单成交生成订单完成:', {
                quote_id: quote.quote_id,
                quote_no: quote.quote_no,
                order_id: created.order_id,
                order_no: created.order_no,
            });
            return created;
        });

        await recordOperation({
            operationType: 'QUOTE',
            operationCode: 'update_quote_status',
            operationDesc: `报价单「${quote.quote_no}」成交,自动生成销售订单「${order.order_no}」`,
            operatorId: dto.user_id,
            targetType: 'quotation',
            targetId: quote.quote_id,
            targetName: quote.quote_no,
            oldValue: JSON.stringify({ biz_status: quote.biz_status }),
            newValue: JSON.stringify({
                biz_status: QuotationBizStatus.Success,
                order_id: order.order_id,
                order_no: order.order_no,
            }),
        });
        await recordOperation({
            operationType: 'ORDER',
            operationCode: 'create_order',
            operationDesc: `报价单「${quote.quote_no}」成交自动生成销售订单「${order.order_no}」`,
            operatorId: dto.user_id,
            targetType: 'sales_order',
            targetId: order.order_id,
            targetName: order.order_no,
            newValue: JSON.stringify({
                quote_no: quote.quote_no,
                order_title: orderTitle,
                customer_name: quote.customer_name,
                amount: quote.total_amount,
            }),
        });
        return {
            result: 0,
            msg: '成交成功,已自动生成销售订单',
            datas: {
                order_id: order.order_id,
                order_no: order.order_no,
                order_created: true,
            },
        };
    }

    /**
     * 生成报价单编号:BJ+8位日期+3位当日递增(如BJ20261204001)
     * - 取当日同格式最大序号递增,跨天自动归零;单日上限999
     * - 须在事务内调用,并发唯一冲突由数据库唯一约束兜底
     */
    private async generateQuoteNo(manager: EntityManager): Promise<string> {
        const today = dayjs().format('YYYYMMDD');
        const result = await manager
            .createQueryBuilder(Quotation, 'quote')
            .select('MAX(SUBSTRING(quote.quote_no, 11)::INTEGER)', 'maxNum')
            .where('quote.quote_no ~ :pattern', { pattern: '^BJ[0-9]{8}[0-9]{3}$' })
            .andWhere('SUBSTRING(quote.quote_no, 3, 8) = :today', { today })
            .getRawOne();

        const nextNum = (Number(result?.maxNum) || 0) + 1;
        if (nextNum > 999) {
            throw new BusinessError(9000, '报价单编号已达当日上限');
        }
        return `BJ${today}${String(nextNum).padStart(3, '0')}`;
    }

    /**
     * 按明细行计算总金额:行金额=数量×单价,总金额=行合计
     * - 以分为单位累加,避免浮点误差
     *
     * @param items 报价明细
     */
    private calcTotalAmount(items: QuotationItemDto[]): string {
        let totalCent = 0;
        for (const item of items) {
            totalCent += Math.round(item.quantity * item.price * 100);
        }
        return (totalCent / 100).toFixed(2);
    }

    /**
     * 构建报价明细行实体:行金额服务端计算,不信任客户端传值
     *
     * @param manager 事务管理器
     * @param quoteId 所属报价单ID
     * @param items 报价明细DTO
     */
    private buildItemEntities(
        manager: EntityManager,
        quoteId: string,
        items: QuotationItemDto[]
    ): QuotationItem[] {
        const now = new Date();
        return items.map((item, index) =>
            manager.create(QuotationItem, {
                item_id: v7().replace(/-/g, ''),
                quote_id: quoteId,
                sort_order: index,
                product_name: item.product_name,
                spec1: item.spec1 ?? null,
                spec2: item.spec2 ?? null,
                unit: item.unit ?? null,
                quantity: item.quantity,
                price: item.price.toFixed(2),
                amount: (Math.round(item.quantity * item.price * 100) / 100).toFixed(2),
                remark: item.remark ?? null,
                status: CommonStatus.Normal,
                create_time: now,
                update_time: now,
            })
        );
    }

    /**
     * 组装成交生成订单的备注:来源单号 + 报价说明(货期/开票/有效期)
     *
     * @param quote 报价单
     */
    private composeOrderRemark(quote: Quotation): string {
        const parts: string[] = [`来源报价单${quote.quote_no}`];
        if (quote.delivery_note) {
            parts.push(`货期:${quote.delivery_note}`);
        }
        if (quote.invoice_note) {
            parts.push(`开票说明:${quote.invoice_note}`);
        }
        parts.push(`报价有效期${quote.valid_days}天`);
        return parts.join('；').slice(0, 500);
    }
}
