import { Entity, Column, PrimaryColumn } from 'typeorm';

/**
 * 合同实体
 *
 * 五类合同(收入/支出/人力/资产/其他)的统一台账单据:
 * - 公共列 + 分类专属可空列,不按分类建多表;分类专属字段的归属由 Service 层校验
 * - 编号格式 {年份}{前缀}-{4位年度序号}(如2026SR-1001),按(前缀,年份)从1001递增、跨年重置,系统生成不可改
 *   前缀:收入SR/支出ZC/人力RL/资产ZA/其他QT,与现有单据编号(前缀+日期+当日序号)格式刻意并存
 * - 软删除沿用 status(1/2);合同状态独立为 contract_status(1-执行中/2-已终止,手动切换)
 * - 收入/支出可关联发票(invoice_ids 数组,纯引用);收入类另有合同明细子表
 * - 附件存文件登记表 relation_id 数组,详情按 object_name 生成预览地址
 */
@Entity({ schema: 'inventory', name: 'contract' })
export class Contract {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    contract_id: string;

    // ============ 单据信息 ============

    @Column({
        type: 'varchar',
        length: 20,
        comment: '合同编号,格式{年份}{前缀}-{4位年度序号}(如2026SR-1001),系统生成不可改',
    })
    contract_no: string;

    @Column({
        type: 'int',
        comment: '合同分类:1-收入,2-支出,3-人力,4-资产,5-其他(创建后不可改,决定编号前缀与字段组)',
    })
    category: number;

    @Column({
        type: 'varchar',
        length: 50,
        nullable: true,
        comment:
            '子类型,分类下固定枚举可空(如收入:销售合同/服务或咨询合同/框架协议与订单/代理分销)',
    })
    sub_type: string | null;

    @Column({ type: 'varchar', length: 200, comment: '描述(合同名称/摘要)' })
    description: string;

    @Column({ type: 'date', comment: '签订日期' })
    sign_date: Date;

    @Column({ type: 'varchar', length: 32, comment: '创建人用户ID' })
    user_id: string;

    // ============ 收入/支出共有字段 ============

    @Column({
        type: 'varchar',
        length: 100,
        nullable: true,
        comment: '对方单位(收入/支出类,自由文本不关联客户档案)',
    })
    counterparty: string | null;

    @Column({ type: 'varchar', length: 50, nullable: true, comment: '联系人(收入/支出类)' })
    contact_name: string | null;

    @Column({ type: 'varchar', length: 20, nullable: true, comment: '联系方式(收入/支出类)' })
    contact_phone: string | null;

    @Column({
        type: 'numeric',
        precision: 12,
        scale: 2,
        nullable: true,
        comment: '预付金额(收入/支出类,与终付/总额独立不校验加总)',
    })
    prepay_amount: string | null;

    @Column({
        type: 'numeric',
        precision: 12,
        scale: 2,
        nullable: true,
        comment: '终付金额(收入/支出类)',
    })
    final_amount: string | null;

    @Column({
        type: 'numeric',
        precision: 12,
        scale: 2,
        nullable: true,
        comment: '合同总额含税(收入/支出类)',
    })
    total_amount: string | null;

    @Column({
        type: 'varchar',
        array: true,
        nullable: true,
        comment:
            '关联发票ID数组(invoice.invoice_id,收入绑销项/支出绑进项,纯引用不改发票状态;同一发票至多被一个合同绑定,应用层约束)',
    })
    invoice_ids: string[] | null;

    // ============ 收入专属字段 ============

    @Column({
        type: 'varchar',
        length: 200,
        nullable: true,
        comment: '发票要求(收入类,自由文本,如:1%专票)',
    })
    invoice_requirement: string | null;

    @Column({ type: 'date', nullable: true, comment: '终止日期(收入/支出类,实际终止日)' })
    end_date: Date | null;

    @Column({
        type: 'date',
        nullable: true,
        comment: '预结束日(收入类,预计履行结束日,与终止日期独立)',
    })
    planned_end_date: Date | null;

    @Column({
        type: 'date',
        nullable: true,
        comment: '预催款日期(收入类,进入15天窗口前端显示催款提醒)',
    })
    remind_date: Date | null;

    @Column({ type: 'int', nullable: true, comment: '是否开票(收入类):1-否,2-是' })
    is_invoiced: number | null;

    // ============ 支出专属字段 ============

    @Column({ type: 'int', nullable: true, comment: '汇款方式(支出类):1-对公,2-报销' })
    remit_type: number | null;

    @Column({ type: 'int', nullable: true, comment: '是否收票(支出类):1-否,2-是' })
    is_invoice_received: number | null;

    // ============ 单据形态 ============

    @Column({ type: 'int', default: 1, comment: '是否电子合同:1-否,2-是' })
    is_electronic: number;

    @Column({ type: 'int', default: 1, comment: '是否纸质合同:1-否,2-是' })
    is_paper: number;

    @Column({
        type: 'varchar',
        array: true,
        nullable: true,
        comment: '附件文件ID数组(minio_file.relation_id,不设张数上限)',
    })
    attachments: string[] | null;

    @Column({ type: 'varchar', length: 500, nullable: true, comment: '备注' })
    remark: string | null;

    // ============ 状态与惯例字段 ============

    @Column({
        type: 'int',
        default: 1,
        comment: '合同状态:1-执行中,2-已终止(独立于软删除,手动切换)',
    })
    contract_status: number;

    @Column({ type: 'int', default: 1, comment: '状态:1-正常,2-停用(软删除)' })
    status: number;

    @Column({ type: 'timestamp', comment: '创建时间' })
    create_time: Date;

    @Column({ type: 'timestamp', comment: '更新时间' })
    update_time: Date;
}

/**
 * 合同明细行实体(仅收入类)
 *
 * 产品名称/产品编码/SN码全部手填,不关联产品库,无数量/单价/金额字段;
 * 编辑整单时旧行软删(status=2)并写入新行,排序号(sort_order)保持填写顺序
 */
@Entity({ schema: 'inventory', name: 'contract_item' })
export class ContractItem {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    item_id: string;

    // ============ 关联信息 ============

    @Column({ type: 'varchar', length: 32, comment: '所属合同ID(contract.contract_id)' })
    contract_id: string;

    @Column({ type: 'int', default: 0, comment: '排序号,从0开始按填写顺序' })
    sort_order: number;

    // ============ 合同明细 ============

    @Column({ type: 'varchar', length: 100, comment: '产品名称(行内必填)' })
    product_name: string;

    @Column({ type: 'varchar', length: 100, nullable: true, comment: '产品编码(选填,自由文本)' })
    product_code: string | null;

    @Column({
        type: 'varchar',
        array: true,
        nullable: true,
        comment: 'SN码数组(选填,前端逐个录入)',
    })
    sn_codes: string[] | null;

    // ============ 惯例字段 ============

    @Column({ type: 'int', default: 1, comment: '状态:1-正常,2-停用(编辑整单替换时旧行置停用)' })
    status: number;

    @Column({ type: 'timestamp', comment: '创建时间' })
    create_time: Date;

    @Column({ type: 'timestamp', comment: '更新时间' })
    update_time: Date;
}
