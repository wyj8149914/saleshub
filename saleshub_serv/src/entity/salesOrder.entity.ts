import { Entity, Column, PrimaryColumn } from 'typeorm';

/**
 * 销售订单实体
 *
 * 仅记整单信息(客户/联系方式/金额/预交货日期),不拆产品明细行
 * - 客户信息与报价单一致:档案ID + 快照冗余(名称/联系人/联系方式/联系地址),档案变更不影响历史订单
 * - 订单状态:1-未完成,2-已发货,3-已完成,4-已取消(取消即终态,不另设软删除字段)
 * - 收款状态:由已收金额推导(0-未收,部分-部分收款,足额-已收款)
 */
@Entity({ schema: 'inventory', name: 'sales_order' })
export class SalesOrder {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    order_id: string;

    // ============ 单据信息 ============

    @Column({
        type: 'varchar',
        length: 50,
        comment: '订单编号,格式XS+8位日期+3位当日递增(如XS20261204001)',
    })
    order_no: string;

    @Column({ type: 'varchar', length: 100, comment: '订单名称' })
    order_title: string;

    @Column({ type: 'varchar', length: 32, comment: '创建人用户ID' })
    user_id: string;

    // ============ 客户信息(快照冗余,与报价单一致) ============

    @Column({
        type: 'varchar',
        length: 32,
        nullable: true,
        comment: '客户档案ID(customer.customer_id,存量订单可能为空)',
    })
    customer_id: string | null;

    @Column({ type: 'varchar', length: 100, comment: '客户名称(快照)' })
    customer_name: string;

    @Column({
        type: 'varchar',
        length: 50,
        nullable: true,
        comment: '联系人(快照,存量订单可能为空)',
    })
    contact_name: string | null;

    @Column({ type: 'varchar', length: 20, comment: '联系方式(快照)' })
    contact_phone: string;

    @Column({ type: 'varchar', length: 255, nullable: true, comment: '联系地址(快照,选填)' })
    contact_address: string | null;

    // ============ 金额与状态 ============

    @Column({ type: 'numeric', precision: 12, scale: 2, comment: '订单金额' })
    amount: string;

    @Column({ type: 'numeric', precision: 12, scale: 2, default: 0, comment: '已收金额,默认0' })
    received_amount: string;

    @Column({
        type: 'int',
        default: 1,
        comment: '收款状态:1-未收款,2-部分收款,3-已收款(由已收金额推导落库)',
    })
    pay_status: number;

    @Column({
        type: 'date',
        nullable: true,
        comment: '预交货日期(报价单成交自动生成时为空,待订单侧维护)',
    })
    delivery_date: Date | null;

    @Column({ type: 'int', default: 1, comment: '订单状态:1-未完成,2-已发货,3-已完成,4-已取消' })
    order_status: number;

    @Column({ type: 'varchar', length: 500, nullable: true, comment: '备注' })
    remark: string | null;

    // ============ 发货信息(生产订单全部包装完成后在订单侧发货) ============

    @Column({ type: 'varchar', length: 50, nullable: true, comment: '发货单号(手填快递/物流单号)' })
    shipment_no: string | null;

    @Column({
        type: 'varchar',
        array: true,
        nullable: true,
        comment: '发货图片relation_id列表(VARCHAR数组,每项为minio_file.relation_id)',
    })
    shipment_images: string[] | null;

    @Column({ type: 'timestamp', nullable: true, comment: '发货时间' })
    shipment_time: Date | null;

    // ============ 关联信息 ============

    @Column({
        type: 'varchar',
        length: 32,
        nullable: true,
        comment: '合同文件ID(minio_file.relation_id)',
    })
    contract_file_id: string | null;

    @Column({
        type: 'varchar',
        length: 32,
        nullable: true,
        comment: '关联销项发票ID(invoice.invoice_id,1:1,换绑自动释放旧发票)',
    })
    invoice_id: string | null;

    @Column({
        type: 'varchar',
        length: 32,
        nullable: true,
        comment: '来源报价单ID(quotation.quote_id,成交自动生成,幂等标记)',
    })
    quote_id: string | null;

    // ============ 惯例字段 ============

    @Column({ type: 'int', default: 1, comment: '状态:1-正常,2-停用' })
    status: number;

    @Column({ type: 'timestamp', comment: '创建时间' })
    create_time: Date;

    @Column({ type: 'timestamp', comment: '更新时间' })
    update_time: Date;
}
