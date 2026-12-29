import { Entity, Column, PrimaryColumn } from 'typeorm';

/**
 * 周期待办模板实体
 *
 * 按固定周期自动生成待办实例的规则配置,仅管理员维护;
 * 扫描规则:每天检查 今天 >= 下次生成日期,则生成"今天所在周期"的待办实例,
 * 并把下次生成日期推进到下一周期首日(单条规则统一覆盖宕机自愈/删除实例不复活等边界);
 * is_enabled 与 status 分离:停用=暂停生成可恢复;删除=软删,停止未来生成,历史实例保留
 */
@Entity({ schema: 'inventory', name: 'recurring_todo' })
export class RecurringTodo {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    recurring_id: string;

    // ============ 基本信息 ============

    @Column({
        type: 'varchar',
        length: 100,
        comment: '事项名称(生成实例标题的主体,标题=周期标识+事项名称)',
    })
    title: string;

    @Column({
        type: 'varchar',
        length: 32,
        comment: '待办类型ID(inventory.todo_type.type_id,生成实例照抄)',
    })
    type_id: string;

    @Column({ type: 'int', default: 1, comment: '周期:1-每周,2-每月,3-每季,4-每年' })
    cycle_type: number;

    @Column({
        type: 'int',
        default: 4,
        comment: '重要程度:1-重要紧急,2-重要不紧急,3-不重要紧急,4-不重要不紧急(生成实例照抄)',
    })
    priority: number;

    // ============ 生成调度 ============

    @Column({
        type: 'date',
        comment: '下次生成日期(扫描:今天>=该日期则生成并推进到下一周期首日)',
    })
    next_generate_date: Date;

    @Column({
        type: 'int',
        default: 1,
        comment: '是否启用:1-启用,2-停用(停用暂停生成,与软删除分离)',
    })
    is_enabled: number;

    // ============ 附件与备注 ============

    @Column({ type: 'varchar', length: 500, nullable: true, comment: '备注(选填,生成实例照抄)' })
    remark: string | null;

    @Column({ type: 'varchar', length: 32, comment: '创建人用户ID(生成的实例创建人同此)' })
    user_id: string;

    // ============ 惯例字段 ============

    @Column({
        type: 'int',
        default: 1,
        comment: '状态:1-正常,2-删除(软删停止未来生成,历史实例保留)',
    })
    status: number;

    @Column({ type: 'timestamp', comment: '创建时间' })
    create_time: Date;

    @Column({ type: 'timestamp', comment: '更新时间' })
    update_time: Date;
}

/**
 * 周期待办模板执行人关联实体
 *
 * 执行人多选,一个模板对应多个执行人;
 * 生成实例时照抄到 todo_executor;
 * UNIQUE(recurring_id, user_id) 防止重复关联
 */
@Entity({ schema: 'inventory', name: 'recurring_todo_executor' })
export class RecurringTodoExecutor {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    relation_id: string;

    // ============ 关联信息 ============

    @Column({
        type: 'varchar',
        length: 32,
        comment: '周期模板ID(inventory.recurring_todo.recurring_id)',
    })
    recurring_id: string;

    @Column({ type: 'varchar', length: 32, comment: '执行人用户ID' })
    user_id: string;

    // ============ 惯例字段 ============

    @Column({ type: 'timestamp', comment: '创建时间' })
    create_time: Date;

    @Column({ type: 'timestamp', comment: '更新时间' })
    update_time: Date;
}
