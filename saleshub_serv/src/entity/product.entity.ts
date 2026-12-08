import { Entity, Column, PrimaryColumn } from 'typeorm';

@Entity({ schema: 'inventory', name: 'product' })
export class Product {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    product_id: string;

    @Column({ type: 'varchar', length: 100, comment: '产品名称' })
    name: string;

    @Column({ type: 'varchar', length: 50, unique: true, comment: '产品编码,唯一标识' })
    code: string;

    @Column({ type: 'text', nullable: true, comment: '产品描述' })
    description: string;

    @Column({ type: 'varchar', length: 32, nullable: true, comment: '产品图片 file.relation_id' })
    image_id: string;

    @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true, comment: '产品价格' })
    price: number;

    @Column({ type: 'text', nullable: true, comment: '备注' })
    remark: string;

    @Column({ type: 'int', default: 1, comment: '状态:1-正常,2-停用' })
    status: number;

    @Column({ type: 'timestamp', comment: '创建时间' })
    create_time: Date;

    @Column({ type: 'timestamp', comment: '更新时间' })
    update_time: Date;

    @Column({ type: 'varchar', length: 40, nullable: true, comment: '产品型号' })
    model: string;
}

@Entity({ schema: 'inventory', name: 'product_item' })
export class ProductItem {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    relation_id: string;

    @Column({ type: 'varchar', length: 32, comment: '产品ID' })
    product_id: string;

    @Column({
        type: 'varchar',
        length: 32,
        nullable: true,
        comment: '所属模块ID，NULL表示产品直接关联',
    })
    module_id: string | null;

    @Column({ type: 'varchar', length: 32, comment: '零件ID' })
    item_id: string;

    @Column({ type: 'int', default: 1, comment: '单台产品所需数量' })
    quantity_per_product: number;

    @Column({
        type: 'varchar',
        length: 32,
        comment: 'BOM 指定的零件规格 inventory_item_spec.spec_id',
    })
    spec_id: string;

    @Column({ type: 'text', nullable: true, comment: '备注' })
    remark: string | null;

    @Column({ type: 'int', default: 1, comment: '状态:1-正常,2-停用' })
    status: number;

    @Column({ type: 'timestamp', comment: '创建时间' })
    create_time: Date;

    @Column({ type: 'timestamp', comment: '更新时间' })
    update_time: Date;
}

@Entity({ schema: 'inventory', name: 'product_module' })
export class ProductModule {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    module_id: string;

    @Column({ type: 'varchar', length: 32, comment: '产品ID' })
    product_id: string;

    @Column({ type: 'varchar', length: 100, comment: '模块名称' })
    name: string;

    @Column({ type: 'int', default: 0, comment: '排序号' })
    sort_order: number;

    @Column({ type: 'text', nullable: true, comment: '备注' })
    remark: string;

    @Column({ type: 'int', default: 1, comment: '状态:1-正常,2-停用' })
    status: number;

    @Column({ type: 'timestamp', comment: '创建时间' })
    create_time: Date;

    @Column({ type: 'timestamp', comment: '更新时间' })
    update_time: Date;
}
