import { Entity, Column, PrimaryColumn, Unique } from 'typeorm';

/**
 * 客户档案实体
 *
 * 销售业务的客户主数据,由报价单等单据引用:
 * - 单据上以快照冗余客户信息,客户档案后续改名/停用不影响历史单据展示
 * - 无物理删除,仅停用(status=2),已引用该客户的历史单据不受影响
 */
@Unique('uk_customer_name', ['customer_name'])
@Entity({ schema: 'inventory', name: 'customer' })
export class Customer {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    customer_id: string;

    @Column({ type: 'varchar', length: 100, comment: '客户名称,全局唯一(含停用)' })
    customer_name: string;

    @Column({ type: 'varchar', length: 50, comment: '联系人' })
    contact_name: string;

    @Column({ type: 'varchar', length: 20, comment: '联系方式' })
    contact_phone: string;

    @Column({
        type: 'varchar',
        length: 255,
        nullable: true,
        comment: '客户地址(选填,报价单PDF展示用)',
    })
    address: string | null;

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
