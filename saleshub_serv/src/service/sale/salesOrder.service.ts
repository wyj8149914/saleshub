import dayjs from 'dayjs';
import { EntityManager, In } from 'typeorm';
import { v7 } from 'uuid';
import { AppDataSource } from '../../config/database.config';
import { Customer } from '../../entity/customer.entity';
import { Invoice } from '../../entity/invoice.entity';
import { SalesOrder } from '../../entity/salesOrder.entity';
import { ProductionOrder } from '../../entity/productionOrder.entity';
import { MinioFile } from '../../entity/file.entity';
import {
    BindOrderInvoiceDto,
    CreateOrderDto,
    ListOrderDto,
    OrderIdDto,
    ReceiveOrderDto,
    UpdateOrderDto,
} from '../../dto/salesOrder.dto';
import { getLogger } from '../../utils/logger.util';
import { generateFileUrl } from '../../config/minio.config';
import { BusinessError } from '../../utils/error.util';
import { recordOperation } from '../log';
import { CommonStatus } from '../../interfaces/common.enum';
import { OrderStatus, PayStatus } from '../../interfaces/salesOrder.enum';
import { InvoiceDirection } from '../../interfaces/invoice.enum';
import { ProductionStatus } from '../../interfaces/production.enum';

/** 新建响应 */
interface OrderCreateResult {
    result: number;
    msg: string;
    datas?: { order_id: string; order_no: string };
}

/** 修改/删除/收款/状态变更响应 */
interface OrderOpResult {
    result: number;
    msg: string;
    datas?: { received_amount: string; pay_status: number };
}

/** 列表条目 */
interface OrderListItem {
    order_id: string;
    order_no: string;
    order_title: string | null;
    user_id: string;
    /** 客户档案ID(存量订单可能为null) */
    customer_id: string | null;
    customer_name: string;
    /** 联系人(存量订单可能为null) */
    contact_name: string | null;
    contact_phone: string;
    /** 联系地址(选填) */
    contact_address: string | null;
    amount: string;
    received_amount: string;
    pay_status: number;
    delivery_date: string;
    order_status: number;
    remark: string | null;
    contract_file_id: string | null;
    /** 关联销项发票ID(未关联为null) */
    invoice_id: string | null;
    /** 关联销项发票号码(未关联为null) */
    invoice_number: string | null;
    /** 生产进度:该订单名下生产订单总数(不含取消,无生产订单为0) */
    production_total: number;
    /** 生产进度:其中已发货数量 */
    production_shipped: number;
    status: number;
    create_time: string;
}

/** 列表响应 */
interface OrderListResult {
    result: number;
    msg: string;
    datas?: { total: number; items: OrderListItem[] };
}

/** 详情数据(在列表条目基础上增加更新时间、发货信息与合同文件预览地址) */
interface OrderDetailData extends OrderListItem {
    update_time: string;
    /** 发货单号(未发货为null) */
    shipment_no: string | null;
    /** 发货图片relation_id列表(未发货为null) */
    shipment_images: string[] | null;
    /** 发货时间(未发货为null) */
    shipment_time: string | null;
    /** 发货图片预览地址列表(与 shipment_images 顺序一致) */
    shipment_image_urls?: string[];
    /** 合同文件预览地址(文件缺失时无此字段) */
    contract_url?: string;
    /** 内部联查字段(object_name 仅用于生成预览地址) */
    file_object_name?: string | null;
}

/** 详情响应 */
interface OrderDetailResult {
    result: number;
    msg: string;
    datas?: OrderDetailData;
}

export class SalesOrderService {
    private orderRepository = AppDataSource.getRepository(SalesOrder);
    private productionRepository = AppDataSource.getRepository(ProductionOrder);
    private fileRepository = AppDataSource.getRepository(MinioFile);
    private invoiceRepository = AppDataSource.getRepository(Invoice);
    private customerRepository = AppDataSource.getRepository(Customer);
    private logger = getLogger('SALES_ORDER_SERV');

    /**
     * 校验客户档案存在且正常,返回快照所需字段
     *
     * @param customerId 客户档案ID
     * @returns 客户档案记录,不存在或已停用返回 null
     */
    private async findNormalCustomer(customerId: string): Promise<Customer | null> {
        return this.customerRepository.findOne({
            where: { customer_id: customerId, status: CommonStatus.Normal },
        });
    }

    /**
     * 新建销售订单(POST /order/create)
     * - 订单编号 XS+8位日期+3位当日递增 在事务内生成
     * - 客户信息与报价单一致:按客户档案ID校验档案并带出快照
     *   (客户名称/联系人/联系方式/联系地址),档案后续变更不影响本单
     * - 初始状态:pay_status=1-未收款,received_amount=0,order_status=1-未完成
     *
     * @param dto 新建参数
     */
    async create(dto: CreateOrderDto): Promise<OrderCreateResult> {
        try {
            // 1. 校验客户档案存在且正常
            const customer = await this.findNormalCustomer(dto.customer_id);
            if (!customer) {
                return { result: 1, msg: '客户档案不存在或已停用' };
            }

            const saved = await AppDataSource.transaction(async (manager) => {
                const orderNo = await generateOrderNo(manager);
                const now = new Date();
                const order = manager.create(SalesOrder, {
                    order_id: v7().replace(/-/g, ''),
                    order_no: orderNo,
                    order_title: dto.order_title,
                    user_id: dto.user_id,
                    customer_id: customer.customer_id,
                    customer_name: customer.customer_name,
                    contact_name: customer.contact_name,
                    contact_phone: customer.contact_phone,
                    contact_address: customer.address,
                    amount: dto.amount.toFixed(2),
                    received_amount: '0.00',
                    pay_status: PayStatus.Unpaid,
                    delivery_date: new Date(`${dto.delivery_date}T00:00:00`),
                    order_status: OrderStatus.PendingDelivery,
                    remark: dto.remark ?? null,
                    contract_file_id: dto.contract_file_id ?? null,
                    status: CommonStatus.Normal,
                    create_time: now,
                    update_time: now,
                });
                await manager.save(order);

                this.logger.info('销售订单新建完成:', {
                    order_id: order.order_id,
                    order_no: order.order_no,
                });
                return order;
            });
            await recordOperation({
                operationType: 'ORDER',
                operationCode: 'create_order',
                operationDesc: `新建销售订单「${saved.order_no}」`,
                operatorId: dto.user_id,
                targetType: 'sales_order',
                targetId: saved.order_id,
                targetName: saved.order_no,
                newValue: JSON.stringify({
                    order_no: saved.order_no,
                    order_title: dto.order_title,
                    customer_name: customer.customer_name,
                    amount: dto.amount,
                    delivery_date: dto.delivery_date,
                }),
            });
            return {
                result: 0,
                msg: '创建成功',
                datas: { order_id: saved.order_id, order_no: saved.order_no },
            };
        } catch (error) {
            this.logger.error('销售订单新建失败:', error);
            await recordOperation({
                operationType: 'ORDER',
                operationCode: 'create_order',
                operationDesc: '新建销售订单失败',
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
     * 修改销售订单(POST /order/update)
     * - 仅正常状态(status=1)且 1-未完成 的订单可修改;订单编号与创建人不可改
     * - 仅可修改基本信息,全部字段可选,仅更新传入字段
     * - 客户信息与报价单一致:传入 customer_id 时校验档案并重新带出快照
     *   (客户名称/联系人/联系方式/联系地址),不传则保持原有客户信息
     * - 修改订单金额时,按已收金额与新金额重新推导收款状态落库
     *
     * @param dto 修改参数(order_id 必填,其余可选)
     */
    async update(dto: UpdateOrderDto): Promise<OrderOpResult> {
        try {
            // 1. 校验订单存在
            const order = await this.orderRepository.findOne({
                where: { order_id: dto.order_id, status: CommonStatus.Normal },
            });
            if (!order) {
                return { result: 1, msg: '销售订单不存在或已停用' };
            }

            // 2. 仅未完成订单可编辑(发货/完成后金额与合同已定型)
            if (order.order_status !== OrderStatus.PendingDelivery) {
                return { result: 1, msg: '仅未完成订单可编辑' };
            }

            // 2. 传入客户档案ID时校验档案并重新带出快照
            let customerSnapshot: Customer | null = null;
            if (dto.customer_id !== undefined) {
                customerSnapshot = await this.findNormalCustomer(dto.customer_id);
                if (!customerSnapshot) {
                    return { result: 1, msg: '客户档案不存在或已停用' };
                }
            }

            // 3. 更新基本信息;金额变更时重算收款状态(以分为单位比较,避免浮点误差)
            const newAmount = dto.amount !== undefined ? dto.amount.toFixed(2) : order.amount;
            const payStatus = this.derivePayStatus(order.received_amount, newAmount);

            await this.orderRepository.update(
                { order_id: dto.order_id },
                {
                    order_title: dto.order_title ?? order.order_title,
                    customer_id: customerSnapshot?.customer_id ?? order.customer_id,
                    customer_name: customerSnapshot?.customer_name ?? order.customer_name,
                    contact_name: customerSnapshot?.contact_name ?? order.contact_name,
                    contact_phone: customerSnapshot?.contact_phone ?? order.contact_phone,
                    contact_address: customerSnapshot?.address ?? order.contact_address,
                    amount: newAmount,
                    pay_status: payStatus,
                    delivery_date: dto.delivery_date
                        ? new Date(`${dto.delivery_date}T00:00:00`)
                        : order.delivery_date,
                    remark: dto.remark ?? order.remark,
                    contract_file_id: dto.contract_file_id ?? order.contract_file_id,
                    update_time: new Date(),
                }
            );
            this.logger.info('销售订单修改完成:', { order_id: dto.order_id });

            await recordOperation({
                operationType: 'ORDER',
                operationCode: 'update_order',
                operationDesc: `修改销售订单「${order.order_no}」`,
                targetType: 'sales_order',
                targetId: order.order_id,
                targetName: order.order_no,
                oldValue: JSON.stringify({
                    order_title: order.order_title,
                    customer_name: order.customer_name,
                    contact_phone: order.contact_phone,
                    amount: order.amount,
                    delivery_date: order.delivery_date,
                }),
                newValue: JSON.stringify({
                    order_title: dto.order_title ?? order.order_title,
                    customer_name: customerSnapshot?.customer_name ?? order.customer_name,
                    contact_phone: customerSnapshot?.contact_phone ?? order.contact_phone,
                    amount: newAmount,
                    delivery_date: dto.delivery_date ?? order.delivery_date,
                }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('销售订单修改失败:', error);
            await recordOperation({
                operationType: 'ORDER',
                operationCode: 'update_order',
                operationDesc: '修改销售订单失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                targetId: dto.order_id,
            });
            return { result: 1, msg: '修改失败' };
        }
    }

    /**
     * 分页查询销售订单列表(GET /order/list)
     * - 只查正常状态(status=1),已停用订单不展示
     * - 联查关联销项发票号码(invoice_number,未关联为null)
     * - 支持筛选:订单状态、收款状态、预交货日期区间(含起止当天)、
     *   关键字(订单编号/客户名称模糊匹配)
     * - 按创建时间降序
     *
     * @param dto 分页与筛选参数
     */
    async list(dto: ListOrderDto): Promise<OrderListResult> {
        try {
            const queryBuilder = this.orderRepository
                .createQueryBuilder('order')
                .leftJoin(Invoice, 'invoice', 'invoice.invoice_id = order.invoice_id')
                .select([
                    'order.order_id AS order_id',
                    'order.order_no AS order_no',
                    'order.order_title AS order_title',
                    'order.customer_id AS customer_id',
                    'order.customer_name AS customer_name',
                    'order.contact_name AS contact_name',
                    'order.contact_phone AS contact_phone',
                    'order.contact_address AS contact_address',
                    'order.amount AS amount',
                    'order.received_amount AS received_amount',
                    'order.pay_status AS pay_status',
                    "to_char(order.delivery_date, 'YYYY-MM-DD') AS delivery_date",
                    'order.order_status AS order_status',
                    'order.remark AS remark',
                    'order.invoice_id AS invoice_id',
                    'invoice.invoice_number AS invoice_number',
                    "to_char(order.create_time, 'YYYY-MM-DD HH24:MI:SS') AS create_time",
                ])
                .where('order.status = :status', { status: CommonStatus.Normal });

            if (dto.order_status) {
                queryBuilder.andWhere('order.order_status = :orderStatus', {
                    orderStatus: dto.order_status,
                });
            }
            if (dto.pay_status) {
                queryBuilder.andWhere('order.pay_status = :payStatus', {
                    payStatus: dto.pay_status,
                });
            }
            if (dto.start_date) {
                queryBuilder.andWhere('order.delivery_date >= :startDate', {
                    startDate: dto.start_date,
                });
            }
            if (dto.end_date) {
                // 结束日期含当天:与「止日期次日零点」比较
                queryBuilder.andWhere('order.delivery_date < :endDate', {
                    endDate: dayjs(dto.end_date).add(1, 'day').format('YYYY-MM-DD'),
                });
            }
            if (dto.create_start_date) {
                queryBuilder.andWhere('order.create_time >= :createStartDate', {
                    createStartDate: dto.create_start_date,
                });
            }
            if (dto.create_end_date) {
                // 创建时间止含当天:与「止日期次日零点」比较(看板下钻按创建时间口径筛选,与预交货日期独立)
                queryBuilder.andWhere('order.create_time < :createEndDate', {
                    createEndDate: dayjs(dto.create_end_date).add(1, 'day').format('YYYY-MM-DD'),
                });
            }
            if (dto.keyword) {
                queryBuilder.andWhere(
                    '(order.order_no LIKE :keyword OR order.customer_name LIKE :keyword)',
                    {
                        keyword: `%${dto.keyword}%`,
                    }
                );
            }

            const start = (dto.pageIndex - 1) * dto.pageSize;
            const total = await queryBuilder.getCount();
            const items = await queryBuilder
                .orderBy('order.create_time', 'DESC')
                .limit(dto.pageSize)
                .offset(start)
                .getRawMany<OrderListItem>();

            // 批量挂载生产进度(名下生产订单总数/已发货数)
            await this.attachProductionAgg(items);

            return { result: 0, msg: 'success', datas: { total, items } };
        } catch (error) {
            this.logger.error('查询销售订单列表失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    /**
     * 查询销售订单详情(GET /order/detail)
     * - 只查正常状态(status=1),不存在或已停用返回「销售订单不存在」
     * - 返回订单全部业务字段及合同文件预览地址 contract_url
     *   (通过 contract_file_id 关联 minio_file 生成,文件缺失时无此字段)
     *
     * @param dto 订单ID
     */
    async detail(dto: OrderIdDto): Promise<OrderDetailResult> {
        try {
            const row = await this.orderRepository
                .createQueryBuilder('order')
                .leftJoin(MinioFile, 'file', 'file.relation_id = order.contract_file_id')
                .leftJoin(Invoice, 'invoice', 'invoice.invoice_id = order.invoice_id')
                .select([
                    'order.order_id AS order_id',
                    'order.order_no AS order_no',
                    'order.order_title AS order_title',
                    'order.user_id AS user_id',
                    'order.customer_id AS customer_id',
                    'order.customer_name AS customer_name',
                    'order.contact_name AS contact_name',
                    'order.contact_phone AS contact_phone',
                    'order.contact_address AS contact_address',
                    'order.amount AS amount',
                    'order.received_amount AS received_amount',
                    'order.pay_status AS pay_status',
                    "to_char(order.delivery_date, 'YYYY-MM-DD HH24:MI:SS') AS delivery_date",
                    'order.order_status AS order_status',
                    'order.remark AS remark',
                    'order.contract_file_id AS contract_file_id',
                    'order.invoice_id AS invoice_id',
                    'invoice.invoice_number AS invoice_number',
                    'order.shipment_no AS shipment_no',
                    'order.shipment_images AS shipment_images',
                    "to_char(order.shipment_time, 'YYYY-MM-DD HH24:MI:SS') AS shipment_time",
                    'order.status AS status',
                    "to_char(order.create_time, 'YYYY-MM-DD HH24:MI:SS') AS create_time",
                    "to_char(order.update_time, 'YYYY-MM-DD HH24:MI:SS') AS update_time",
                    'file.object_name AS file_object_name',
                ])
                .where('order.order_id = :orderId AND order.status = :status', {
                    orderId: dto.order_id,
                    status: CommonStatus.Normal,
                })
                .getRawOne<OrderDetailData>();

            if (!row) {
                return { result: 1, msg: '销售订单不存在' };
            }

            // 合同文件联查字段(object_name 仅用于生成预览地址)
            const datas = { ...row };
            if (datas.file_object_name) {
                datas.contract_url = generateFileUrl(datas.file_object_name);
            }
            delete datas.file_object_name;

            // 发货时间格式化
            datas.shipment_time = row.shipment_time ? String(row.shipment_time) : null;

            // 发货图片预览地址(联查 minio_file)
            if (row.shipment_images?.length) {
                const files = await this.fileRepository.find({
                    where: { relation_id: In(row.shipment_images) },
                });
                const urlMap = new Map(
                    files.map((file) => [file.relation_id, generateFileUrl(file.object_name)])
                );
                datas.shipment_image_urls = row.shipment_images
                    .map((id) => urlMap.get(id))
                    .filter((url): url is string => !!url);
            }

            // 挂载生产进度
            await this.attachProductionAgg([datas]);

            return { result: 0, msg: 'success', datas };
        } catch (error) {
            this.logger.error('查询销售订单详情失败:', error);
            return { result: 1, msg: '查询失败' };
        }
    }

    /**
     * 删除销售订单(POST /order/delete)
     * - 仅 4-已取消 订单可删除(软删除:status 置为2,不再出现在列表/详情中)
     *
     * @param dto 订单ID
     */
    async delete(dto: OrderIdDto): Promise<OrderOpResult> {
        try {
            const order = await this.orderRepository.findOne({
                where: { order_id: dto.order_id, status: CommonStatus.Normal },
            });
            if (!order) {
                return { result: 1, msg: '销售订单不存在或已停用' };
            }

            // 仅已取消订单可删除
            if (order.order_status !== OrderStatus.Cancelled) {
                return { result: 1, msg: '仅已取消订单可删除' };
            }

            await this.orderRepository.update(
                { order_id: dto.order_id },
                { status: CommonStatus.Disabled, update_time: new Date() }
            );
            this.logger.info('销售订单删除完成:', {
                order_id: dto.order_id,
                order_no: order.order_no,
            });

            await recordOperation({
                operationType: 'ORDER',
                operationCode: 'delete_order',
                operationDesc: `删除销售订单「${order.order_no}」`,
                targetType: 'sales_order',
                targetId: order.order_id,
                targetName: order.order_no,
                oldValue: JSON.stringify({
                    order_no: order.order_no,
                    order_title: order.order_title,
                    customer_name: order.customer_name,
                    amount: order.amount,
                    status: order.status,
                }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('销售订单删除失败:', error);
            await recordOperation({
                operationType: 'ORDER',
                operationCode: 'delete_order',
                operationDesc: '删除销售订单失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                targetId: dto.order_id,
            });
            return { result: 1, msg: '删除失败' };
        }
    }

    /**
     * 销售订单收款(POST /order/receive)
     * - 传本次收款金额,累加到已收金额;累加后不得超过订单金额
     * - 仅正常状态且未取消的订单可收款
     * - pay_status 由已收/订单金额自动推导落库
     *
     * @param dto 订单ID与本次收款金额
     */
    async receive(dto: ReceiveOrderDto): Promise<OrderOpResult> {
        try {
            // 1. 校验订单存在且未取消
            const order = await this.orderRepository.findOne({
                where: { order_id: dto.order_id, status: CommonStatus.Normal },
            });
            if (!order) {
                return { result: 1, msg: '销售订单不存在或已停用' };
            }
            if (order.order_status === OrderStatus.Cancelled) {
                return { result: 1, msg: '已取消订单不可收款' };
            }

            // 2. 校验累加后不超过订单金额(以分为单位比较,避免浮点误差)
            const newReceived =
                Math.round(Number(order.received_amount) * 100) +
                Math.round(dto.received_amount * 100);
            const amountCent = Math.round(Number(order.amount) * 100);
            if (newReceived > amountCent) {
                return { result: 1, msg: '收款金额超过订单未收金额' };
            }

            // 3. 累加已收金额并推导收款状态
            const newReceivedStr = (newReceived / 100).toFixed(2);
            const payStatus = this.derivePayStatus(newReceivedStr, order.amount);
            await this.orderRepository.update(
                { order_id: dto.order_id },
                { received_amount: newReceivedStr, pay_status: payStatus, update_time: new Date() }
            );
            this.logger.info('销售订单收款完成:', {
                order_id: dto.order_id,
                received_amount: newReceivedStr,
                pay_status: payStatus,
            });

            await recordOperation({
                operationType: 'ORDER',
                operationCode: 'receive_order',
                operationDesc: `销售订单「${order.order_no}」收款 ${dto.received_amount} 元`,
                targetType: 'sales_order',
                targetId: order.order_id,
                targetName: order.order_no,
                oldValue: JSON.stringify({
                    received_amount: order.received_amount,
                    pay_status: order.pay_status,
                }),
                newValue: JSON.stringify({
                    received_amount: newReceivedStr,
                    pay_status: payStatus,
                }),
            });
            return {
                result: 0,
                msg: 'success',
                datas: { received_amount: newReceivedStr, pay_status: payStatus },
            };
        } catch (error) {
            this.logger.error('销售订单收款失败:', error);
            await recordOperation({
                operationType: 'ORDER',
                operationCode: 'receive_order',
                operationDesc: '销售订单收款失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                targetId: dto.order_id,
            });
            return { result: 1, msg: '操作失败' };
        }
    }

    /**
     * 取消销售订单(POST /order/cancel)
     * - 仅 1-未完成 订单可取消(已取消为终态,发货/完成后不可取消)
     * - 名下存在未取消的生产订单时不可取消,需先取消对应生产订单
     * - 取消后订单进入 4-已取消 终态,可删除
     *
     * @param dto 订单ID
     */
    async cancel(dto: OrderIdDto): Promise<OrderOpResult> {
        try {
            const order = await this.orderRepository.findOne({
                where: { order_id: dto.order_id, status: CommonStatus.Normal },
            });
            if (!order) {
                return { result: 1, msg: '销售订单不存在或已停用' };
            }
            if (order.order_status === OrderStatus.Cancelled) {
                return { result: 1, msg: '订单已取消,无需重复操作' };
            }
            if (order.order_status !== OrderStatus.PendingDelivery) {
                return { result: 1, msg: '仅未完成订单可取消' };
            }

            // 名下生产订单须已全部取消
            const blockMsg = await this.findActiveProductionMsg(order);
            if (blockMsg) {
                return { result: 1, msg: blockMsg };
            }

            await this.orderRepository.update(
                { order_id: dto.order_id },
                { order_status: OrderStatus.Cancelled, update_time: new Date() }
            );
            this.logger.info('销售订单取消完成:', {
                order_id: dto.order_id,
                order_no: order.order_no,
            });

            await recordOperation({
                operationType: 'ORDER',
                operationCode: 'cancel_order',
                operationDesc: `取消销售订单「${order.order_no}」`,
                targetType: 'sales_order',
                targetId: order.order_id,
                targetName: order.order_no,
                oldValue: JSON.stringify({ order_status: order.order_status }),
                newValue: JSON.stringify({ order_status: OrderStatus.Cancelled }),
            });
            return { result: 0, msg: '取消成功' };
        } catch (error) {
            this.logger.error('销售订单取消失败:', error);
            await recordOperation({
                operationType: 'ORDER',
                operationCode: 'cancel_order',
                operationDesc: '取消销售订单失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                targetId: dto.order_id,
            });
            return { result: 1, msg: '取消失败' };
        }
    }

    /**
     * 销售订单关联销项发票(POST /order/bindInvoice)
     * - 发票与订单 1:1(同支出费用单关联模式),仅可关联销项发票
     * - 重复关联同一发票幂等返回成功;换绑自动释放旧发票(旧记录被覆盖)
     * - 发票已被其他订单关联时拒绝并提示订单编号
     *
     * @param dto 订单ID与销项发票ID
     */
    async bindInvoice(dto: BindOrderInvoiceDto): Promise<OrderOpResult> {
        try {
            // 1. 校验订单存在且正常
            const order = await this.orderRepository.findOne({
                where: { order_id: dto.order_id, status: CommonStatus.Normal },
            });
            if (!order) {
                return { result: 1, msg: '销售订单不存在或已停用' };
            }

            // 2. 重复关联同一发票:幂等成功
            if (order.invoice_id === dto.invoice_id) {
                return { result: 0, msg: 'success' };
            }

            // 3. 校验发票存在且为销项发票
            const invoice = await this.invoiceRepository.findOne({
                where: { invoice_id: dto.invoice_id, status: CommonStatus.Normal },
                select: ['invoice_id', 'invoice_direction'],
            });
            if (!invoice) {
                return { result: 1, msg: '发票不存在或已作废' };
            }
            if (invoice.invoice_direction !== InvoiceDirection.Output) {
                return { result: 1, msg: '仅销项发票可关联销售订单' };
            }

            // 4. 校验发票未被其他订单关联
            const bound = await this.orderRepository.findOne({
                where: { invoice_id: dto.invoice_id, status: CommonStatus.Normal },
                select: ['order_id', 'order_no'],
            });
            if (bound && bound.order_id !== dto.order_id) {
                return {
                    result: 1,
                    msg: '该发票已被销售订单关联,订单编号:' + bound.order_no,
                };
            }

            // 5. 回填发票ID(换绑时旧发票自动释放)
            await this.orderRepository.update(
                { order_id: dto.order_id },
                { invoice_id: dto.invoice_id, update_time: new Date() }
            );
            this.logger.info('销售订单关联发票完成:', {
                order_id: dto.order_id,
                invoice_id: dto.invoice_id,
            });

            await recordOperation({
                operationType: 'ORDER',
                operationCode: 'bind_order_invoice',
                operationDesc: `销售订单「${order.order_no}」关联销项发票`,
                operatorId: dto.user_id,
                targetType: 'sales_order',
                targetId: order.order_id,
                targetName: order.order_no,
                oldValue: JSON.stringify({ invoice_id: order.invoice_id }),
                newValue: JSON.stringify({ invoice_id: dto.invoice_id }),
            });
            return { result: 0, msg: 'success' };
        } catch (error) {
            this.logger.error('销售订单关联发票失败:', error);
            await recordOperation({
                operationType: 'ORDER',
                operationCode: 'bind_order_invoice',
                operationDesc: '销售订单关联发票失败',
                operationResult: 2,
                errorMsg: (error as Error).message,
                targetId: dto.order_id,
            });
            return { result: 1, msg: '操作失败' };
        }
    }

    /**
     * 批量挂载生产进度到订单条目(名下生产订单总数/已发货数)
     * - 只统计正常状态(status=1)且未取消(production_status!=9)的生产订单
     * - 无生产订单时补 0,前端据此展示「未生产」
     *
     * @param items 订单条目列表(含 order_id,原地追加 production_total/production_shipped)
     */
    private async attachProductionAgg(
        items: { order_id: string; production_total: number; production_shipped: number }[]
    ): Promise<void> {
        const orderIds = [...new Set(items.map((item) => item.order_id))];
        if (orderIds.length === 0) {
            return;
        }
        for (const item of items) {
            item.production_total = 0;
            item.production_shipped = 0;
        }
        const rows = await this.productionRepository
            .createQueryBuilder('po')
            .select([
                'po.sales_order_id AS sales_order_id',
                'COUNT(*) AS total',
                'COUNT(*) FILTER (WHERE po.production_status = 6) AS shipped',
            ])
            .where('po.sales_order_id IN (:...orderIds)', { orderIds })
            .andWhere('po.status = :status', { status: CommonStatus.Normal })
            .andWhere('po.production_status != :cancelled', { cancelled: 9 })
            .groupBy('po.sales_order_id')
            .getRawMany<{ sales_order_id: string; total: string; shipped: string }>();

        const aggMap = new Map(
            rows.map((row) => [
                row.sales_order_id,
                { total: Number(row.total), shipped: Number(row.shipped) },
            ])
        );
        for (const item of items) {
            const agg = aggMap.get(item.order_id);
            if (agg) {
                item.production_total = agg.total;
                item.production_shipped = agg.shipped;
            }
        }
    }

    /**
     * 校验订单是否可取消:名下存在未取消的生产订单时返回拦截文案,否则返回 null
     *
     * @param order 待取消的销售订单
     */
    private async findActiveProductionMsg(order: SalesOrder): Promise<string | null> {
        const productions = await this.productionRepository.find({
            where: { sales_order_id: order.order_id, status: CommonStatus.Normal },
            select: ['production_id', 'production_no', 'production_status'],
        });
        const active = productions.filter(
            (p) => p.production_status !== ProductionStatus.Cancelled
        );
        if (active.length) {
            const noList = active.map((p) => p.production_no).join('、');
            return `生产订单「${noList}」尚未取消,请先取消名下生产订单`;
        }
        return null;
    }

    /**
     * 推导收款状态:由已收金额与订单金额比较得出
     * - 0-未收 → 1-未收款;部分 → 2-部分收款;足额 → 3-已收款
     * - 以分为单位比较,避免浮点误差
     *
     * @param receivedAmountStr 已收金额(数字字符串)
     * @param amountStr 订单金额(数字字符串)
     */
    private derivePayStatus(receivedAmountStr: string, amountStr: string): number {
        const receivedCent = Math.round(Number(receivedAmountStr) * 100);
        const amountCent = Math.round(Number(amountStr) * 100);
        if (receivedCent <= 0) {
            return PayStatus.Unpaid;
        }
        if (receivedCent >= amountCent) {
            return PayStatus.Paid;
        }
        return PayStatus.Partial;
    }
}

/**
 * 生成订单编号:XS+8位日期+3位当日递增(如XS20261204001)
 * - 取当日同格式最大序号递增,跨天自动归零;单日上限999
 * - 须在事务内调用,并发唯一冲突由数据库唯一约束兜底
 * - 导出供报价单成交自动生成销售订单时复用
 */
export async function generateOrderNo(manager: EntityManager): Promise<string> {
    const today = dayjs().format('YYYYMMDD');
    const result = await manager
        .createQueryBuilder(SalesOrder, 'order')
        .select('MAX(SUBSTRING(order.order_no, 11)::INTEGER)', 'maxNum')
        .where('order.order_no ~ :pattern', { pattern: '^XS[0-9]{8}[0-9]{3}$' })
        .andWhere('SUBSTRING(order.order_no, 3, 8) = :today', { today })
        .getRawOne();

    const nextNum = (Number(result?.maxNum) || 0) + 1;
    if (nextNum > 999) {
        throw new BusinessError(9000, '销售订单编号已达当日上限');
    }
    return `XS${today}${String(nextNum).padStart(3, '0')}`;
}
