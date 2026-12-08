import { Entity, Column, PrimaryColumn } from 'typeorm';

/**
 * 流程分类实体
 *
 * 流程管理模块的归类标签(如研发、生产),由管理员维护;
 * 通过 category_type 区分用途:1-流程分类(流程预览用),2-经验分类(经验记录用);
 * 分类名在正常状态(status=1)且同一类型范围内唯一(应用层校验),停用后可重名复用
 */
@Entity({ schema: 'inventory', name: 'process_category' })
export class ProcessCategory {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    category_id: string;

    @Column({ type: 'varchar', length: 50, comment: '分类名称,正常状态下同类型内唯一' })
    category_name: string;

    @Column({ type: 'int', default: 1, comment: '分类类型:1-流程分类,2-经验分类' })
    category_type: number;

    @Column({ type: 'int', comment: '排序号,同类型内升序排列,新增分类追加到末尾' })
    sort: number;

    @Column({ type: 'varchar', length: 32, comment: '创建人用户ID' })
    user_id: string;

    // ============ 惯例字段 ============

    @Column({ type: 'int', default: 1, comment: '状态:1-正常,2-停用' })
    status: number;

    @Column({ type: 'timestamp', comment: '创建时间' })
    create_time: Date;

    @Column({ type: 'timestamp', comment: '更新时间' })
    update_time: Date;
}
