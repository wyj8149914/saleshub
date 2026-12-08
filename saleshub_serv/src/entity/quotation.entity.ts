import { Entity, Column, PrimaryColumn } from 'typeorm';

/**
 * 报价单实体
 *
 * 销售报价单据,成交(biz_status=2)后自动生成销售订单(sales_order.quote_id 关联):
 * - 客户信息为创建时从客户档案带出的快照冗余,档案变更不影响历史单据
 * - 编号格式 BJ+8位日期+3位当日递增(如BJ20261204001)
 * - 总金额由明细自动合计,不接收客户端传值
 * - 产品/规格为自由文本,不关联产品库
 */
@Entity({ schema: 'inventory', name: 'quotation' })
export class Quotation {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    quote_id: string;

    // ============ 单据信息 ============

    @Column({
        type: 'varchar',
        length: 50,
        comment: '报价单编号,格式BJ+8位日期+3位当日递增(如BJ20261204001)',
    })
    quote_no: string;

    @Column({ type: 'varchar', length: 32, comment: '创建人用户ID' })
    user_id: string;

    // ============ 客户信息(快照冗余) ============

    @Column({ type: 'varchar', length: 32, comment: '客户档案ID(customer.customer_id)' })
    customer_id: string;

    @Column({ type: 'varchar', length: 100, comment: '客户名称(创建时快照)' })
    customer_name: string;

    @Column({ type: 'varchar', length: 255, nullable: true, comment: '客户地址(创建时快照,选填)' })
    customer_address: string | null;

    @Column({ type: 'varchar', length: 50, comment: '联系人(创建时快照)' })
    contact_name: string;

    @Column({ type: 'varchar', length: 20, comment: '联系方式(创建时快照)' })
    contact_phone: string;

    // ============ 报价内容 ============

    @Column({ type: 'date', comment: '报价日期,默认当天' })
    quote_date: Date;

    @Column({
        type: 'varchar',
        length: 500,
        nullable: true,
        comment: '相关说明(货期,如:货期7天内)',
    })
    delivery_note: string | null;

    @Column({
        type: 'varchar',
        length: 500,
        nullable: true,
        comment: '相关开票说明(如:以上报价为含1%普/专票,含运费)',
    })
    invoice_note: string | null;

    @Column({ type: 'int', default: 15, comment: '报价有效期天数,默认15' })
    valid_days: number;

    @Column({ type: 'numeric', precision: 12, scale: 2, comment: '报价总金额(明细自动合计)' })
    total_amount: string;

    // ============ 状态与关联 ============

    @Column({
        type: 'int',
        default: 1,
        comment: '业务状态:1-已报价,2-成交(自动生成销售订单),3-未成交',
    })
    biz_status: number;

    @Column({
        type: 'varchar',
        length: 32,
        nullable: true,
        comment: '最近一次生成的PDF文件ID(minio_file.relation_id)',
    })
    pdf_file_id: string | null;

    // ============ 惯例字段 ============

    @Column({ type: 'int', default: 1, comment: '状态:1-正常,2-停用(软删除)' })
    status: number;

    @Column({ type: 'timestamp', comment: '创建时间' })
    create_time: Date;

    @Column({ type: 'timestamp', comment: '更新时间' })
    update_time: Date;
}

/**
 * 报价明细行实体
 *
 * 记录报价的产品/规格/数量/单价,行金额(quantity*price)由服务端计算落库;
 * 编辑整单时旧行软删(status=2)并写入新行,排序号(sort_order)保持填写顺序
 */
@Entity({ schema: 'inventory', name: 'quotation_item' })
export class QuotationItem {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    item_id: string;

    // ============ 关联信息 ============

    @Column({ type: 'varchar', length: 32, comment: '所属报价单ID(quotation.quote_id)' })
    quote_id: string;

    @Column({ type: 'int', default: 0, comment: '排序号,从0开始按填写顺序' })
    sort_order: number;

    // ============ 报价明细 ============

    @Column({ type: 'varchar', length: 100, comment: '产品名称' })
    product_name: string;

    @Column({ type: 'varchar', length: 200, nullable: true, comment: '详情规格1(选填)' })
    spec1: string | null;

    @Column({ type: 'varchar', length: 200, nullable: true, comment: '详情规格2(选填)' })
    spec2: string | null;

    @Column({ type: 'varchar', length: 20, nullable: true, comment: '单位(如:片/件)' })
    unit: string | null;

    @Column({ type: 'int', comment: '数量' })
    quantity: number;

    @Column({ type: 'numeric', precision: 12, scale: 2, comment: '单价' })
    price: string;

    @Column({ type: 'numeric', precision: 12, scale: 2, comment: '行金额(数量*单价,服务端计算)' })
    amount: string;

    @Column({ type: 'varchar', length: 500, nullable: true, comment: '行备注' })
    remark: string | null;

    // ============ 惯例字段 ============

    @Column({ type: 'int', default: 1, comment: '状态:1-正常,2-停用(编辑整单替换时旧行置停用)' })
    status: number;

    @Column({ type: 'timestamp', comment: '创建时间' })
    create_time: Date;

    @Column({ type: 'timestamp', comment: '更新时间' })
    update_time: Date;
}
