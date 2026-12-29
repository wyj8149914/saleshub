import { Entity, Column, PrimaryColumn } from 'typeorm';

/**
 * 生产订单实体
 *
 * 销售订单完成后进入生产的单据,流程:生产步骤串行 -> 检验 -> 包装 -> 待出库 -> 已出库:
 * - 必须关联销售订单,一单可含多个产品行(production_order_item),创建时勾选,创建后不可修改
 * - 生产步骤(production_step)由所选模板(production_step_template)生成,订单内可增删改
 * - 检验项(production_inspection)由检验模板(inspection_template)生成,全部合格才能进入包装
 * - 包装材料(production_package_material)完成包装时合并生成一张出库单
 * - 出库操作在包装完成后由订单侧手动执行(按零件各仓分配明细出库),出库后本单状态由 5-待出库 变为 6-已出库
 */
@Entity({ schema: 'inventory', name: 'production_order' })
export class ProductionOrder {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    production_id: string;

    // ============ 单据信息 ============

    @Column({
        type: 'varchar',
        length: 50,
        comment: '生产订单编号,格式SC+8位日期+3位当日递增(如SC20261208001)',
    })
    production_no: string;

    @Column({ type: 'varchar', length: 32, comment: '关联销售订单ID(sales_order.order_id)' })
    sales_order_id: string;

    @Column({ type: 'varchar', length: 50, comment: '关联销售订单编号(创建时快照)' })
    sales_order_no: string;

    @Column({
        type: 'varchar',
        length: 32,
        nullable: true,
        comment: '来源步骤模板ID(production_step_template.template_id)',
    })
    template_id: string | null;

    // ============ 状态与进度 ============

    @Column({
        type: 'int',
        default: 1,
        comment: '生产订单状态:1-待生产,2-生产中,3-检验中,4-包装中,5-待出库,6-已出库,9-已取消',
    })
    production_status: number;

    @Column({
        type: 'timestamp',
        nullable: true,
        comment: '检验完成时间(全部检验项合格后完成检验时写入)',
    })
    inspection_completed_time: Date | null;

    @Column({
        type: 'timestamp',
        nullable: true,
        comment: '包装完成时间(完成包装出库后写入)',
    })
    package_completed_time: Date | null;

    // ============ 检验/包装阶段设置(整阶段一份,检验项不单独设置) ============

    @Column({ type: 'date', nullable: true, comment: '检验阶段截止日期' })
    inspection_deadline: Date | null;

    @Column({ type: 'varchar', length: 32, nullable: true, comment: '检验阶段负责人用户ID' })
    inspection_owner_user_id: string | null;

    @Column({
        type: 'int',
        default: 2,
        comment: '检验阶段是否添加待办:1-否,2-是(默认添加,负责人+截止日期齐全后自动生成待办)',
    })
    inspection_add_todo: number;

    @Column({
        type: 'varchar',
        length: 200,
        nullable: true,
        comment: '检验阶段待办备注(生成待办时写入待办备注,选填)',
    })
    inspection_todo_remark: string | null;

    @Column({
        type: 'varchar',
        length: 32,
        nullable: true,
        comment: '检验阶段关联待办ID(inventory.todo.todo_id)',
    })
    inspection_todo_id: string | null;

    @Column({ type: 'date', nullable: true, comment: '包装阶段截止日期' })
    package_deadline: Date | null;

    @Column({ type: 'varchar', length: 32, nullable: true, comment: '包装阶段负责人用户ID' })
    package_owner_user_id: string | null;

    @Column({
        type: 'int',
        default: 2,
        comment: '包装阶段是否添加待办:1-否,2-是(默认添加,负责人+截止日期齐全后自动生成待办)',
    })
    package_add_todo: number;

    @Column({
        type: 'varchar',
        length: 200,
        nullable: true,
        comment: '包装阶段待办备注(生成待办时写入待办备注,选填)',
    })
    package_todo_remark: string | null;

    @Column({
        type: 'varchar',
        length: 32,
        nullable: true,
        comment: '包装阶段关联待办ID(inventory.todo.todo_id)',
    })
    package_todo_id: string | null;

    @Column({ type: 'varchar', length: 500, nullable: true, comment: '备注' })
    remark: string | null;

    @Column({ type: 'varchar', length: 32, comment: '创建人用户ID' })
    user_id: string;

    // ============ 惯例字段 ============

    @Column({ type: 'int', default: 1, comment: '状态:1-正常,2-停用(软删除)' })
    status: number;

    @Column({ type: 'timestamp', comment: '创建时间' })
    create_time: Date;

    @Column({ type: 'timestamp', comment: '更新时间' })
    update_time: Date;
}

/**
 * 生产订单产品行实体
 *
 * 一张生产订单可包含多个产品(创建时勾选产品+数量),创建后不可修改;
 * 产品名称为创建时快照;备料出库数量 = 数量 × BOM quantity_per_product
 */
@Entity({ schema: 'inventory', name: 'production_order_item' })
export class ProductionOrderItem {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    item_id: string;

    @Column({
        type: 'varchar',
        length: 32,
        comment: '所属生产订单ID(production_order.production_id)',
    })
    production_id: string;

    @Column({ type: 'varchar', length: 32, comment: '产品ID(product.product_id)' })
    product_id: string;

    @Column({ type: 'varchar', length: 100, comment: '产品名称(创建时快照)' })
    product_name: string;

    @Column({ type: 'int', comment: '生产数量(台数)' })
    quantity: number;

    // ============ 惯例字段 ============

    @Column({ type: 'int', default: 1, comment: '状态:1-正常,2-停用' })
    status: number;

    @Column({ type: 'timestamp', comment: '创建时间' })
    create_time: Date;

    @Column({ type: 'timestamp', comment: '更新时间' })
    update_time: Date;
}

/**
 * 生产步骤实例实体
 *
 * 由模板生成,订单内可增删改;严格串行:按 sort_order 顺序,前一步未完成下一步不可操作;
 * - 普通步骤(排单等):仅基座字段
 * - 备料BOM步骤:完成时按 产品行BOM展开+补充零件(production_step_material) 合并出库
 * - 制备步骤:记录自制/外包与供应商备注
 * - 待办联动:add_todo=2 且负责人+截止日期齐全时自动生成待办,完成步骤时自动完结
 */
@Entity({ schema: 'inventory', name: 'production_step' })
export class ProductionStep {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    step_id: string;

    @Column({
        type: 'varchar',
        length: 32,
        comment: '所属生产订单ID(production_order.production_id)',
    })
    production_id: string;

    @Column({ type: 'varchar', length: 50, comment: '步骤名称(如:排单/备料BOM/制备)' })
    step_name: string;

    @Column({ type: 'int', default: 1, comment: '步骤类型:1-普通,2-备料BOM,3-制备' })
    step_type: number;

    @Column({ type: 'int', default: 0, comment: '排序号,从0开始,完成顺序按此串行' })
    sort_order: number;

    // ============ 基座字段 ============

    @Column({ type: 'date', nullable: true, comment: '排单期/预计截止日期' })
    deadline: Date | null;

    @Column({ type: 'varchar', length: 32, nullable: true, comment: '负责人用户ID' })
    owner_user_id: string | null;

    @Column({
        type: 'int',
        default: 2,
        comment: '是否添加待办:1-否,2-是(默认添加,负责人+截止日期齐全后自动生成待办)',
    })
    add_todo: number;

    @Column({
        type: 'varchar',
        length: 32,
        nullable: true,
        comment: '关联待办ID(inventory.todo.todo_id)',
    })
    todo_id: string | null;

    @Column({
        type: 'varchar',
        length: 200,
        nullable: true,
        comment: '待办备注(add_todo=2生成待办时写入待办备注,选填)',
    })
    todo_remark: string | null;

    @Column({ type: 'int', default: 1, comment: '是否完成:1-否,2-是(完成即进入下一步)' })
    is_completed: number;

    @Column({ type: 'timestamp', nullable: true, comment: '完成时间' })
    completed_time: Date | null;

    // ============ 制备型步骤专属 ============

    @Column({ type: 'int', nullable: true, comment: '制备方式:1-自制,2-外包(仅制备型步骤)' })
    make_type: number | null;

    @Column({
        type: 'varchar',
        length: 200,
        nullable: true,
        comment: '供应商名称/备注(仅制备型步骤)',
    })
    supplier_note: string | null;

    // ============ 惯例字段 ============

    @Column({ type: 'int', default: 1, comment: '状态:1-正常,2-停用(删除步骤为软删除)' })
    status: number;

    @Column({ type: 'timestamp', comment: '创建时间' })
    create_time: Date;

    @Column({ type: 'timestamp', comment: '更新时间' })
    update_time: Date;
}

/**
 * 备料补充零件实体
 *
 * 备料BOM步骤"查漏"添加的额外零件;步骤完成出库时与产品BOM展开合并,
 * 同规格数量累加后生成一张出库单
 */
@Entity({ schema: 'inventory', name: 'production_step_material' })
export class ProductionStepMaterial {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    material_id: string;

    @Column({ type: 'varchar', length: 32, comment: '所属备料步骤ID(production_step.step_id)' })
    step_id: string;

    @Column({ type: 'varchar', length: 32, comment: '所属生产订单ID(冗余,便于校验)' })
    production_id: string;

    @Column({ type: 'varchar', length: 32, comment: '零件ID(inventory_item.item_id)' })
    item_id: string;

    @Column({ type: 'varchar', length: 32, comment: '零件规格ID(inventory_item_spec.spec_id)' })
    spec_id: string;

    @Column({ type: 'int', comment: '补充数量' })
    quantity: number;

    // ============ 惯例字段 ============

    @Column({ type: 'int', default: 1, comment: '状态:1-正常,2-停用' })
    status: number;

    @Column({ type: 'timestamp', comment: '创建时间' })
    create_time: Date;

    @Column({ type: 'timestamp', comment: '更新时间' })
    update_time: Date;
}

/**
 * 检验项实例实体
 *
 * 创建生产订单时由检验模板生成,订单内可增删改;
 * 全部检验项合格(is_passed=2)后才能完成检验进入包装
 */
@Entity({ schema: 'inventory', name: 'production_inspection' })
export class ProductionInspection {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    inspection_id: string;

    @Column({
        type: 'varchar',
        length: 32,
        comment: '所属生产订单ID(production_order.production_id)',
    })
    production_id: string;

    @Column({ type: 'varchar', length: 100, comment: '检验项名称(如:功能检查/外壳检查)' })
    item_name: string;

    @Column({ type: 'varchar', length: 500, nullable: true, comment: '判定基准' })
    criteria: string | null;

    @Column({ type: 'int', default: 1, comment: '是否合格:1-未判定,2-合格,3-不合格' })
    is_passed: number;

    @Column({ type: 'varchar', length: 500, nullable: true, comment: '备注(不合格时应说明原因)' })
    remark: string | null;

    @Column({ type: 'int', default: 0, comment: '排序号,从0开始' })
    sort_order: number;

    // ============ 惯例字段 ============

    @Column({ type: 'int', default: 1, comment: '状态:1-正常,2-停用(删除检验项为软删除)' })
    status: number;

    @Column({ type: 'timestamp', comment: '创建时间' })
    create_time: Date;

    @Column({ type: 'timestamp', comment: '更新时间' })
    update_time: Date;
}

/**
 * 包装材料实体
 *
 * 检验合格进入包装阶段后由 admin 添加;完成包装时合并生成一张出库单,
 * 清单为空时允许直接完成包装(不出库)
 */
@Entity({ schema: 'inventory', name: 'production_package_material' })
export class ProductionPackageMaterial {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    material_id: string;

    @Column({
        type: 'varchar',
        length: 32,
        comment: '所属生产订单ID(production_order.production_id)',
    })
    production_id: string;

    @Column({ type: 'varchar', length: 32, comment: '零件ID(inventory_item.item_id)' })
    item_id: string;

    @Column({ type: 'varchar', length: 32, comment: '零件规格ID(inventory_item_spec.spec_id)' })
    spec_id: string;

    @Column({ type: 'int', comment: '数量' })
    quantity: number;

    // ============ 惯例字段 ============

    @Column({ type: 'int', default: 1, comment: '状态:1-正常,2-停用' })
    status: number;

    @Column({ type: 'timestamp', comment: '创建时间' })
    create_time: Date;

    @Column({ type: 'timestamp', comment: '更新时间' })
    update_time: Date;
}

/**
 * 生产步骤模板实体
 *
 * 全局多套模板,创建生产订单时选择使用哪套(未选则用默认模板);
 * 删除为软删除,已生成的生产订单步骤不受影响
 */
@Entity({ schema: 'inventory', name: 'production_step_template' })
export class ProductionStepTemplate {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    template_id: string;

    @Column({ type: 'varchar', length: 50, comment: '模板名称' })
    template_name: string;

    @Column({ type: 'int', default: 1, comment: '是否默认模板:1-否,2-是(未指定模板时使用)' })
    is_default: number;

    @Column({ type: 'varchar', length: 500, nullable: true, comment: '备注' })
    remark: string | null;

    @Column({ type: 'varchar', length: 32, comment: '创建人用户ID' })
    user_id: string;

    // ============ 惯例字段 ============

    @Column({ type: 'int', default: 1, comment: '状态:1-正常,2-停用(软删除)' })
    status: number;

    @Column({ type: 'timestamp', comment: '创建时间' })
    create_time: Date;

    @Column({ type: 'timestamp', comment: '更新时间' })
    update_time: Date;
}

/**
 * 生产步骤模板项实体
 *
 * 定义模板内的步骤序列:名称+类型+顺序;编辑模板时旧行软删并写入新行
 */
@Entity({ schema: 'inventory', name: 'production_step_template_item' })
export class ProductionStepTemplateItem {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    relation_id: string;

    @Column({
        type: 'varchar',
        length: 32,
        comment: '所属模板ID(production_step_template.template_id)',
    })
    template_id: string;

    @Column({ type: 'varchar', length: 50, comment: '步骤名称' })
    step_name: string;

    @Column({ type: 'int', default: 1, comment: '步骤类型:1-普通,2-备料BOM,3-制备' })
    step_type: number;

    @Column({ type: 'int', default: 0, comment: '排序号,从0开始' })
    sort_order: number;

    // ============ 惯例字段 ============

    @Column({ type: 'int', default: 1, comment: '状态:1-正常,2-停用' })
    status: number;

    @Column({ type: 'timestamp', comment: '创建时间' })
    create_time: Date;

    @Column({ type: 'timestamp', comment: '更新时间' })
    update_time: Date;
}

/**
 * 检验模板实体
 *
 * 全局多套模板,创建生产订单时选择使用哪套(未选则用默认模板)
 */
@Entity({ schema: 'inventory', name: 'inspection_template' })
export class InspectionTemplate {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    template_id: string;

    @Column({ type: 'varchar', length: 50, comment: '模板名称' })
    template_name: string;

    @Column({ type: 'int', default: 1, comment: '是否默认模板:1-否,2-是(未指定模板时使用)' })
    is_default: number;

    @Column({ type: 'varchar', length: 500, nullable: true, comment: '备注' })
    remark: string | null;

    @Column({ type: 'varchar', length: 32, comment: '创建人用户ID' })
    user_id: string;

    // ============ 惯例字段 ============

    @Column({ type: 'int', default: 1, comment: '状态:1-正常,2-停用(软删除)' })
    status: number;

    @Column({ type: 'timestamp', comment: '创建时间' })
    create_time: Date;

    @Column({ type: 'timestamp', comment: '更新时间' })
    update_time: Date;
}

/**
 * 检验模板项实体
 *
 * 定义模板内的检验项:名称+默认判定基准+顺序;编辑模板时旧行软删并写入新行
 */
@Entity({ schema: 'inventory', name: 'inspection_template_item' })
export class InspectionTemplateItem {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    relation_id: string;

    @Column({ type: 'varchar', length: 32, comment: '所属模板ID(inspection_template.template_id)' })
    template_id: string;

    @Column({ type: 'varchar', length: 100, comment: '检验项名称' })
    item_name: string;

    @Column({ type: 'varchar', length: 500, nullable: true, comment: '默认判定基准' })
    criteria: string | null;

    @Column({ type: 'int', default: 0, comment: '排序号,从0开始' })
    sort_order: number;

    // ============ 惯例字段 ============

    @Column({ type: 'int', default: 1, comment: '状态:1-正常,2-停用' })
    status: number;

    @Column({ type: 'timestamp', comment: '创建时间' })
    create_time: Date;

    @Column({ type: 'timestamp', comment: '更新时间' })
    update_time: Date;
}
