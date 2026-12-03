import { Entity, Column, PrimaryColumn } from 'typeorm';

/**
 * 经验记录实体
 *
 * 流程管理下的经验沉淀条目:描述信息+可选单张现场图片;
 * 记录人取创建时的登录用户,记录时间取创建时间;
 * 分类复用流程分类表(process_category),仅允许挂 category_type=2 的经验分类
 */
@Entity({ schema: 'inventory', name: 'experience_record' })
export class ExperienceRecord {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    experience_id: string;

    @Column({
        type: 'varchar',
        length: 32,
        comment: '经验分类ID(inventory.process_category.category_id)',
    })
    category_id: string;

    @Column({ type: 'varchar', length: 1000, comment: '描述信息' })
    description: string;

    @Column({
        type: 'varchar',
        length: 32,
        nullable: true,
        comment: '现场图片minio_file.relation_id(单张,可选)',
    })
    image_id: string | null;

    @Column({ type: 'varchar', length: 32, comment: '记录人用户ID' })
    user_id: string;

    // ============ 惯例字段 ============

    @Column({ type: 'int', default: 1, comment: '状态:1-正常,2-停用' })
    status: number;

    @Column({ type: 'timestamp', comment: '创建时间(即记录时间)' })
    create_time: Date;

    @Column({ type: 'timestamp', comment: '更新时间' })
    update_time: Date;
}
