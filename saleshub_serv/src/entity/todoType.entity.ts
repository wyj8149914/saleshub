import { Entity, Column, PrimaryColumn } from 'typeorm';

/**
 * 待办类型实体
 *
 * 类型由用户自行创建,创建成功后在待办事项中选择;
 * 类型名全局唯一(uk_todo_type_name)
 */
@Entity({ schema: 'inventory', name: 'todo_type' })
export class TodoType {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    type_id: string;

    @Column({ type: 'varchar', length: 50, comment: '类型名称,全局唯一' })
    type_name: string;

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
