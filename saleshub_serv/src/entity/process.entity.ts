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

/**
 * 流程实体
 *
 * 纯模板知识文档,由线性排列的节点构成,不追踪实际执行进度;
 * 全局独立管理,不挂靠产品/订单;每条流程必须归属一个分类
 */
@Entity({ schema: 'inventory', name: 'process' })
export class Process {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    process_id: string;

    @Column({ type: 'varchar', length: 100, comment: '流程名称' })
    process_name: string;

    @Column({
        type: 'varchar',
        length: 32,
        comment: '流程分类ID(inventory.process_category.category_id)',
    })
    category_id: string;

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

/**
 * 流程节点实体
 *
 * 流程中的一个步骤:名称+可选说明文字+单张参考图片;
 * 同一流程内按 sort 升序线性排列;图片存 minio_file.relation_id 单引用;
 * 单独停用节点后排序号留空洞不重排
 */
@Entity({ schema: 'inventory', name: 'process_node' })
export class ProcessNode {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    node_id: string;

    @Column({ type: 'varchar', length: 32, comment: '所属流程ID(inventory.process.process_id)' })
    process_id: string;

    @Column({ type: 'varchar', length: 100, comment: '节点名称' })
    node_name: string;

    @Column({ type: 'varchar', length: 1000, nullable: true, comment: '节点说明文字(可选)' })
    description: string | null;

    @Column({
        type: 'varchar',
        length: 32,
        nullable: true,
        comment: '参考图片minio_file.relation_id(单张,可选)',
    })
    image_id: string | null;

    @Column({ type: 'int', comment: '排序号,同一流程内升序排列,新增节点追加到末尾' })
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
