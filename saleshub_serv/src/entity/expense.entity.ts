import { Entity, Column, PrimaryColumn } from 'typeorm';

/**
 * 支出费用单实体
 *
 * 支出费用分为两类:
 * - 1-有发票采购:关联发票(1:1),记录采购来源渠道,零件/规格/价格明细见 ExpenseItem,
 *   入库时通过 stock_in_record.expense_id 关联本表(支持分批入库)
 * - 2-无发票支出:一般为线下付款,仅记金额/分类/收款方/付款方式
 */
@Entity({ schema: 'inventory', name: 'expense' })
export class Expense {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    expense_id: string;

    // ============ 单据信息 ============

    @Column({ type: 'varchar', length: 50, comment: '费用单编号,格式ZC+6位递增数字(如ZC000001)' })
    expense_no: string;

    @Column({ type: 'varchar', length: 100, nullable: true, comment: '费用名称' })
    expense_title: string | null;

    @Column({ type: 'int', comment: '费用类型:1-有发票采购,2-无发票支出' })
    expense_type: number;

    @Column({ type: 'varchar', length: 32, comment: '创建人用户ID' })
    user_id: string;

    // ============ 关联信息 ============

    @Column({
        type: 'varchar',
        length: 32,
        nullable: true,
        comment: '关联发票ID(invoice.invoice_id)',
    })
    invoice_id: string | null;

    // ============ 费用信息 ============

    @Column({
        type: 'int',
        nullable: true,
        comment: '采购来源渠道:1-淘宝,2-京东,3-1688,4-拼多多,5-抖音,6-线下,99-其他',
    })
    channel: number | null;

    @Column({
        type: 'varchar',
        length: 50,
        nullable: true,
        comment: '电商订单号(淘宝/京东等平台订单,线下采购为空)',
    })
    order_no: string | null;

    @Column({ type: 'numeric', precision: 12, scale: 2, comment: '支出金额' })
    amount: string;

    @Column({ type: 'timestamp', comment: '支出日期' })
    expense_date: Date;

    @Column({
        type: 'int',
        nullable: true,
        comment: '支出分类:1-办公资产费,2-差旅费,3-成本费,4-接待费,5-快递费,6-软件服务费,7-其他',
    })
    category: number | null;

    // ============ 支付信息 ============

    @Column({
        type: 'varchar',
        length: 100,
        nullable: true,
        comment: '收款方/对方名称(无发票线下付款场景常用)',
    })
    payee: string | null;

    @Column({
        type: 'int',
        nullable: true,
        comment: '付款方式:1-借款代付,2-对公转账,3-个人代付,4-微信,5-支付宝,99-其他',
    })
    payment_method: number | null;

    @Column({ type: 'varchar', length: 500, nullable: true, comment: '备注' })
    remark: string | null;

    @Column({
        type: 'int',
        default: 1,
        comment: '入库状态:1-未入库,2-已入库(通过/expense/stockIn 按采购明细整单入库后回写)',
    })
    stock_in_status: number;

    // ============ 惯例字段 ============

    @Column({ type: 'int', default: 1, comment: '状态:1-正常,2-作废' })
    status: number;

    @Column({ type: 'timestamp', comment: '创建时间' })
    create_time: Date;

    @Column({ type: 'timestamp', comment: '更新时间' })
    update_time: Date;
}

/**
 * 采购明细行实体(仅费用类型1-有发票采购使用)
 *
 * 记录采购的零件/规格/数量/单价,行金额(quantity*price)由查询计算,不落库
 */
@Entity({ schema: 'inventory', name: 'expense_item' })
export class ExpenseItem {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    relation_id: string;

    // ============ 关联信息 ============

    @Column({ type: 'varchar', length: 32, comment: '所属支出费用单ID(expense.expense_id)' })
    expense_id: string;

    @Column({ type: 'varchar', length: 32, comment: '库存零件ID(inventory_item.item_id)' })
    item_id: string;

    @Column({ type: 'varchar', length: 32, comment: '库存规格ID(inventory_item_spec.spec_id)' })
    spec_id: string;

    // ============ 采购明细 ============

    @Column({ type: 'int', comment: '采购数量' })
    quantity: number;

    @Column({
        type: 'numeric',
        precision: 12,
        scale: 2,
        nullable: true,
        comment: '采购单价(可选,未确定时为NULL)',
    })
    price: string | null;

    @Column({ type: 'varchar', length: 500, nullable: true, comment: '备注' })
    remark: string | null;

    // ============ 惯例字段 ============

    @Column({ type: 'int', default: 1, comment: '状态:1-正常,2-停用' })
    status: number;

    @Column({ type: 'timestamp', comment: '创建时间' })
    create_time: Date;

    @Column({ type: 'timestamp', comment: '更新时间' })
    update_time: Date;
}
