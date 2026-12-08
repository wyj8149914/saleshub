import { Entity, Column, PrimaryColumn } from 'typeorm';

/**
 * 登录日志实体
 *
 * 记录每次登录尝试(成功与失败),用于安全审计与异常登录排查
 * - 日志表只插入不更新,惯例字段仅保留 create_time(登录时间)
 */
@Entity({ schema: 'inventory', name: 'login_log' })
export class LoginLog {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    log_id: string;

    // ============ 登录信息 ============

    @Column({ type: 'varchar', length: 50, comment: '尝试登录的用户名' })
    username: string;

    @Column({
        type: 'varchar',
        length: 32,
        nullable: true,
        comment: '登录用户ID(用户名不存在时为空)',
    })
    user_id: string | null;

    @Column({ type: 'int', comment: '登录结果:1-成功,2-失败' })
    result: number;

    @Column({ type: 'varchar', length: 100, nullable: true, comment: '失败原因(成功时为空)' })
    fail_msg: string | null;

    // ============ 客户端信息 ============

    @Column({ type: 'varchar', length: 50, comment: '登录IP' })
    ip: string;

    @Column({ type: 'varchar', length: 255, nullable: true, comment: '浏览器User-Agent' })
    user_agent: string | null;

    // ============ 惯例字段 ============

    @Column({ type: 'timestamp', comment: '登录时间' })
    create_time: Date;
}
