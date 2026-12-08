-- ============================================
-- 生产订单模块建表语句
-- 流程:销售订单 -> 创建生产订单(选步骤模板+勾产品行) -> 生产步骤串行(负责人完成)
--       -> 检验(admin 判定,全合格) -> 包装(admin,材料出库) -> 待发货
--       -> 销售订单发货(admin,填发货单号+图片) -> 生产订单已发货+销售订单已交货
-- 表清单:
--   production_order            生产订单主表
--   production_order_item       生产订单产品行
--   production_step             生产步骤实例(由模板生成,可增删改)
--   production_step_material    备料补充零件(备料BOM步骤查漏添加)
--   production_inspection       检验项实例(由检验模板生成,可增删)
--   production_package_material 包装材料
--   production_step_template(+item)        生产步骤模板
--   inspection_template(+item)             检验模板
--   sales_order 追加发货字段(shipment_no/shipment_images/shipment_time)
-- 约定:
--   生产订单状态:1-待生产,2-生产中,3-检验中,4-包装中,5-待发货,6-已发货,9-已取消
--   步骤类型:1-普通,2-备料BOM,3-制备;  制备方式:1-自制,2-外包
--   编号格式 SC+8位日期+3位当日递增(如SC20261208001)
-- 创建日期: 2026-12-08
-- ============================================

-- ============================================
-- 1. 生产订单主表
-- ============================================
CREATE TABLE IF NOT EXISTS inventory.production_order (
    production_id VARCHAR(32) NOT NULL,
    production_no VARCHAR(50) NOT NULL,
    sales_order_id VARCHAR(32) NOT NULL,
    sales_order_no VARCHAR(50) NOT NULL,
    template_id VARCHAR(32),
    production_status INT NOT NULL DEFAULT 1,
    inspection_completed_time TIMESTAMP,
    package_completed_time TIMESTAMP,
    remark VARCHAR(500),
    user_id VARCHAR(32) NOT NULL,
    status INT NOT NULL DEFAULT 1,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_production_order PRIMARY KEY (production_id),
    CONSTRAINT uk_production_order_no UNIQUE (production_no),
    CONSTRAINT chk_production_order_status
        CHECK (production_status IN (1, 2, 3, 4, 5, 6, 9))
);

COMMENT ON TABLE inventory.production_order IS '生产订单主表';
COMMENT ON COLUMN inventory.production_order.production_id IS '生产订单主键ID';
COMMENT ON COLUMN inventory.production_order.production_no IS '生产订单编号,格式SC+8位日期+3位当日递增(如SC20261208001)';
COMMENT ON COLUMN inventory.production_order.sales_order_id IS '关联销售订单ID(sales_order.order_id)';
COMMENT ON COLUMN inventory.production_order.sales_order_no IS '关联销售订单编号(创建时快照)';
COMMENT ON COLUMN inventory.production_order.template_id IS '来源步骤模板ID(production_step_template.template_id)';
COMMENT ON COLUMN inventory.production_order.production_status IS '生产订单状态:1-待生产,2-生产中,3-检验中,4-包装中,5-待发货,6-已发货,9-已取消';
COMMENT ON COLUMN inventory.production_order.inspection_completed_time IS '检验完成时间(全部检验项合格后完成检验时写入)';
COMMENT ON COLUMN inventory.production_order.package_completed_time IS '包装完成时间(完成包装出库后写入)';
COMMENT ON COLUMN inventory.production_order.remark IS '备注';
COMMENT ON COLUMN inventory.production_order.user_id IS '创建人用户ID';
COMMENT ON COLUMN inventory.production_order.status IS '状态:1-正常,2-停用(软删除)';
COMMENT ON COLUMN inventory.production_order.create_time IS '创建时间';
COMMENT ON COLUMN inventory.production_order.update_time IS '更新时间';

CREATE INDEX IF NOT EXISTS idx_production_order_sales_order ON inventory.production_order (sales_order_id);
CREATE INDEX IF NOT EXISTS idx_production_order_status ON inventory.production_order (production_status);
CREATE INDEX IF NOT EXISTS idx_production_order_user ON inventory.production_order (user_id);

-- ============================================
-- 2. 生产订单产品行(一单多产品,创建时勾选,创建后不可修改)
-- ============================================
CREATE TABLE IF NOT EXISTS inventory.production_order_item (
    item_id VARCHAR(32) NOT NULL,
    production_id VARCHAR(32) NOT NULL,
    product_id VARCHAR(32) NOT NULL,
    product_name VARCHAR(100) NOT NULL,
    quantity INT NOT NULL,
    status INT NOT NULL DEFAULT 1,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_production_order_item PRIMARY KEY (item_id),
    CONSTRAINT chk_production_order_item_qty CHECK (quantity >= 1)
);

COMMENT ON TABLE inventory.production_order_item IS '生产订单产品行表';
COMMENT ON COLUMN inventory.production_order_item.item_id IS '产品行主键ID';
COMMENT ON COLUMN inventory.production_order_item.production_id IS '所属生产订单ID(production_order.production_id)';
COMMENT ON COLUMN inventory.production_order_item.product_id IS '产品ID(product.product_id)';
COMMENT ON COLUMN inventory.production_order_item.product_name IS '产品名称(创建时快照)';
COMMENT ON COLUMN inventory.production_order_item.quantity IS '生产数量(台数)';
COMMENT ON COLUMN inventory.production_order_item.status IS '状态:1-正常,2-停用';
COMMENT ON COLUMN inventory.production_order_item.create_time IS '创建时间';
COMMENT ON COLUMN inventory.production_order_item.update_time IS '更新时间';

CREATE INDEX IF NOT EXISTS idx_production_order_item_pid ON inventory.production_order_item (production_id);
CREATE INDEX IF NOT EXISTS idx_production_order_item_product ON inventory.production_order_item (product_id);

-- ============================================
-- 3. 生产步骤实例(由模板生成,订单内可增删改;严格串行完成)
-- ============================================
CREATE TABLE IF NOT EXISTS inventory.production_step (
    step_id VARCHAR(32) NOT NULL,
    production_id VARCHAR(32) NOT NULL,
    step_name VARCHAR(50) NOT NULL,
    step_type INT NOT NULL DEFAULT 1,
    sort_order INT NOT NULL DEFAULT 0,
    deadline DATE,
    owner_user_id VARCHAR(32),
    add_todo INT NOT NULL DEFAULT 2,
    todo_id VARCHAR(32),
    is_completed INT NOT NULL DEFAULT 1,
    completed_time TIMESTAMP,
    make_type INT,
    supplier_note VARCHAR(200),
    status INT NOT NULL DEFAULT 1,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_production_step PRIMARY KEY (step_id),
    CONSTRAINT chk_production_step_type CHECK (step_type IN (1, 2, 3)),
    CONSTRAINT chk_production_step_add_todo CHECK (add_todo IN (1, 2)),
    CONSTRAINT chk_production_step_completed CHECK (is_completed IN (1, 2)),
    CONSTRAINT chk_production_step_make_type CHECK (make_type IN (1, 2))
);

COMMENT ON TABLE inventory.production_step IS '生产步骤实例表';
COMMENT ON COLUMN inventory.production_step.step_id IS '步骤主键ID';
COMMENT ON COLUMN inventory.production_step.production_id IS '所属生产订单ID(production_order.production_id)';
COMMENT ON COLUMN inventory.production_step.step_name IS '步骤名称(如:排单/备料BOM/制备)';
COMMENT ON COLUMN inventory.production_step.step_type IS '步骤类型:1-普通,2-备料BOM,3-制备';
COMMENT ON COLUMN inventory.production_step.sort_order IS '排序号,从0开始,完成顺序按此串行';
COMMENT ON COLUMN inventory.production_step.deadline IS '排单期/预计截止日期';
COMMENT ON COLUMN inventory.production_step.owner_user_id IS '负责人用户ID(admin_user.user_id)';
COMMENT ON COLUMN inventory.production_step.add_todo IS '是否添加待办:1-否,2-是(默认添加,负责人+截止日期齐全后自动生成待办)';
COMMENT ON COLUMN inventory.production_step.todo_id IS '关联待办ID(inventory.todo.todo_id,自动生成/联动)';
COMMENT ON COLUMN inventory.production_step.is_completed IS '是否完成:1-否,2-是(完成即进入下一步)';
COMMENT ON COLUMN inventory.production_step.completed_time IS '完成时间';
COMMENT ON COLUMN inventory.production_step.make_type IS '制备方式:1-自制,2-外包(仅制备型步骤)';
COMMENT ON COLUMN inventory.production_step.supplier_note IS '供应商名称/备注(仅制备型步骤,外包时可填)';
COMMENT ON COLUMN inventory.production_step.status IS '状态:1-正常,2-停用(删除步骤为软删除)';
COMMENT ON COLUMN inventory.production_step.create_time IS '创建时间';
COMMENT ON COLUMN inventory.production_step.update_time IS '更新时间';

CREATE INDEX IF NOT EXISTS idx_production_step_pid ON inventory.production_step (production_id);
CREATE INDEX IF NOT EXISTS idx_production_step_owner ON inventory.production_step (owner_user_id);

-- ============================================
-- 4. 备料补充零件(备料BOM步骤查漏添加,完成时与BOM展开合并出库)
-- ============================================
CREATE TABLE IF NOT EXISTS inventory.production_step_material (
    material_id VARCHAR(32) NOT NULL,
    step_id VARCHAR(32) NOT NULL,
    production_id VARCHAR(32) NOT NULL,
    item_id VARCHAR(32) NOT NULL,
    spec_id VARCHAR(32) NOT NULL,
    quantity INT NOT NULL,
    status INT NOT NULL DEFAULT 1,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_production_step_material PRIMARY KEY (material_id),
    CONSTRAINT chk_production_step_material_qty CHECK (quantity >= 1)
);

COMMENT ON TABLE inventory.production_step_material IS '备料补充零件表(备料BOM步骤查漏添加)';
COMMENT ON COLUMN inventory.production_step_material.material_id IS '补充零件行主键ID';
COMMENT ON COLUMN inventory.production_step_material.step_id IS '所属备料步骤ID(production_step.step_id)';
COMMENT ON COLUMN inventory.production_step_material.production_id IS '所属生产订单ID(冗余,便于校验)';
COMMENT ON COLUMN inventory.production_step_material.item_id IS '零件ID(inventory_item.item_id)';
COMMENT ON COLUMN inventory.production_step_material.spec_id IS '零件规格ID(inventory_item_spec.spec_id)';
COMMENT ON COLUMN inventory.production_step_material.quantity IS '补充数量';
COMMENT ON COLUMN inventory.production_step_material.status IS '状态:1-正常,2-停用';
COMMENT ON COLUMN inventory.production_step_material.create_time IS '创建时间';
COMMENT ON COLUMN inventory.production_step_material.update_time IS '更新时间';

CREATE INDEX IF NOT EXISTS idx_production_step_material_step ON inventory.production_step_material (step_id);
CREATE INDEX IF NOT EXISTS idx_production_step_material_pid ON inventory.production_step_material (production_id);

-- ============================================
-- 5. 检验项实例(由检验模板生成,订单内可增删;全部合格才能进入包装)
-- ============================================
CREATE TABLE IF NOT EXISTS inventory.production_inspection (
    inspection_id VARCHAR(32) NOT NULL,
    production_id VARCHAR(32) NOT NULL,
    item_name VARCHAR(100) NOT NULL,
    criteria VARCHAR(500),
    is_passed INT NOT NULL DEFAULT 1,
    remark VARCHAR(500),
    sort_order INT NOT NULL DEFAULT 0,
    status INT NOT NULL DEFAULT 1,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_production_inspection PRIMARY KEY (inspection_id),
    CONSTRAINT chk_production_inspection_passed CHECK (is_passed IN (1, 2, 3))
);

COMMENT ON TABLE inventory.production_inspection IS '检验项实例表';
COMMENT ON COLUMN inventory.production_inspection.inspection_id IS '检验项主键ID';
COMMENT ON COLUMN inventory.production_inspection.production_id IS '所属生产订单ID(production_order.production_id)';
COMMENT ON COLUMN inventory.production_inspection.item_name IS '检验项名称(如:功能检查/外壳检查)';
COMMENT ON COLUMN inventory.production_inspection.criteria IS '判定基准';
COMMENT ON COLUMN inventory.production_inspection.is_passed IS '是否合格:1-未判定,2-合格,3-不合格';
COMMENT ON COLUMN inventory.production_inspection.remark IS '备注(不合格时应说明原因)';
COMMENT ON COLUMN inventory.production_inspection.sort_order IS '排序号,从0开始';
COMMENT ON COLUMN inventory.production_inspection.status IS '状态:1-正常,2-停用(删除检验项为软删除)';
COMMENT ON COLUMN inventory.production_inspection.create_time IS '创建时间';
COMMENT ON COLUMN inventory.production_inspection.update_time IS '更新时间';

CREATE INDEX IF NOT EXISTS idx_production_inspection_pid ON inventory.production_inspection (production_id);

-- ============================================
-- 6. 包装材料(完成包装时合并生成一张出库单)
-- ============================================
CREATE TABLE IF NOT EXISTS inventory.production_package_material (
    material_id VARCHAR(32) NOT NULL,
    production_id VARCHAR(32) NOT NULL,
    item_id VARCHAR(32) NOT NULL,
    spec_id VARCHAR(32) NOT NULL,
    quantity INT NOT NULL,
    status INT NOT NULL DEFAULT 1,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_production_package_material PRIMARY KEY (material_id),
    CONSTRAINT chk_production_package_material_qty CHECK (quantity >= 1)
);

COMMENT ON TABLE inventory.production_package_material IS '包装材料表';
COMMENT ON COLUMN inventory.production_package_material.material_id IS '包装材料行主键ID';
COMMENT ON COLUMN inventory.production_package_material.production_id IS '所属生产订单ID(production_order.production_id)';
COMMENT ON COLUMN inventory.production_package_material.item_id IS '零件ID(inventory_item.item_id)';
COMMENT ON COLUMN inventory.production_package_material.spec_id IS '零件规格ID(inventory_item_spec.spec_id)';
COMMENT ON COLUMN inventory.production_package_material.quantity IS '数量';
COMMENT ON COLUMN inventory.production_package_material.status IS '状态:1-正常,2-停用';
COMMENT ON COLUMN inventory.production_package_material.create_time IS '创建时间';
COMMENT ON COLUMN inventory.production_package_material.update_time IS '更新时间';

CREATE INDEX IF NOT EXISTS idx_production_package_material_pid ON inventory.production_package_material (production_id);

-- ============================================
-- 7. 生产步骤模板(全局多套,创建生产订单时选择)
-- ============================================
CREATE TABLE IF NOT EXISTS inventory.production_step_template (
    template_id VARCHAR(32) NOT NULL,
    template_name VARCHAR(50) NOT NULL,
    is_default INT NOT NULL DEFAULT 1,
    remark VARCHAR(500),
    user_id VARCHAR(32) NOT NULL,
    status INT NOT NULL DEFAULT 1,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_production_step_template PRIMARY KEY (template_id),
    CONSTRAINT chk_production_step_template_default CHECK (is_default IN (1, 2))
);

COMMENT ON TABLE inventory.production_step_template IS '生产步骤模板表';
COMMENT ON COLUMN inventory.production_step_template.template_id IS '模板主键ID';
COMMENT ON COLUMN inventory.production_step_template.template_name IS '模板名称';
COMMENT ON COLUMN inventory.production_step_template.is_default IS '是否默认模板:1-否,2-是(创建生产订单未指定模板时使用)';
COMMENT ON COLUMN inventory.production_step_template.remark IS '备注';
COMMENT ON COLUMN inventory.production_step_template.user_id IS '创建人用户ID';
COMMENT ON COLUMN inventory.production_step_template.status IS '状态:1-正常,2-停用';
COMMENT ON COLUMN inventory.production_step_template.create_time IS '创建时间';
COMMENT ON COLUMN inventory.production_step_template.update_time IS '更新时间';

-- ============================================
-- 8. 生产步骤模板项(定义步骤名称+类型+顺序)
-- ============================================
CREATE TABLE IF NOT EXISTS inventory.production_step_template_item (
    relation_id VARCHAR(32) NOT NULL,
    template_id VARCHAR(32) NOT NULL,
    step_name VARCHAR(50) NOT NULL,
    step_type INT NOT NULL DEFAULT 1,
    sort_order INT NOT NULL DEFAULT 0,
    status INT NOT NULL DEFAULT 1,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_production_step_template_item PRIMARY KEY (relation_id),
    CONSTRAINT chk_production_step_template_item_type CHECK (step_type IN (1, 2, 3))
);

COMMENT ON TABLE inventory.production_step_template_item IS '生产步骤模板项表';
COMMENT ON COLUMN inventory.production_step_template_item.relation_id IS '模板项主键ID';
COMMENT ON COLUMN inventory.production_step_template_item.template_id IS '所属模板ID(production_step_template.template_id)';
COMMENT ON COLUMN inventory.production_step_template_item.step_name IS '步骤名称';
COMMENT ON COLUMN inventory.production_step_template_item.step_type IS '步骤类型:1-普通,2-备料BOM,3-制备';
COMMENT ON COLUMN inventory.production_step_template_item.sort_order IS '排序号,从0开始';
COMMENT ON COLUMN inventory.production_step_template_item.status IS '状态:1-正常,2-停用';
COMMENT ON COLUMN inventory.production_step_template_item.create_time IS '创建时间';
COMMENT ON COLUMN inventory.production_step_template_item.update_time IS '更新时间';

CREATE INDEX IF NOT EXISTS idx_production_step_template_item_tid ON inventory.production_step_template_item (template_id);

-- ============================================
-- 9. 检验模板(全局多套,创建生产订单时选择)
-- ============================================
CREATE TABLE IF NOT EXISTS inventory.inspection_template (
    template_id VARCHAR(32) NOT NULL,
    template_name VARCHAR(50) NOT NULL,
    is_default INT NOT NULL DEFAULT 1,
    remark VARCHAR(500),
    user_id VARCHAR(32) NOT NULL,
    status INT NOT NULL DEFAULT 1,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_inspection_template PRIMARY KEY (template_id),
    CONSTRAINT chk_inspection_template_default CHECK (is_default IN (1, 2))
);

COMMENT ON TABLE inventory.inspection_template IS '检验模板表';
COMMENT ON COLUMN inventory.inspection_template.template_id IS '模板主键ID';
COMMENT ON COLUMN inventory.inspection_template.template_name IS '模板名称';
COMMENT ON COLUMN inventory.inspection_template.is_default IS '是否默认模板:1-否,2-是(创建生产订单未指定时使用)';
COMMENT ON COLUMN inventory.inspection_template.remark IS '备注';
COMMENT ON COLUMN inventory.inspection_template.user_id IS '创建人用户ID';
COMMENT ON COLUMN inventory.inspection_template.status IS '状态:1-正常,2-停用';
COMMENT ON COLUMN inventory.inspection_template.create_time IS '创建时间';
COMMENT ON COLUMN inventory.inspection_template.update_time IS '更新时间';

-- ============================================
-- 10. 检验模板项(定义检验项名称+默认判定基准+顺序)
-- ============================================
CREATE TABLE IF NOT EXISTS inventory.inspection_template_item (
    relation_id VARCHAR(32) NOT NULL,
    template_id VARCHAR(32) NOT NULL,
    item_name VARCHAR(100) NOT NULL,
    criteria VARCHAR(500),
    sort_order INT NOT NULL DEFAULT 0,
    status INT NOT NULL DEFAULT 1,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_inspection_template_item PRIMARY KEY (relation_id)
);

COMMENT ON TABLE inventory.inspection_template_item IS '检验模板项表';
COMMENT ON COLUMN inventory.inspection_template_item.relation_id IS '模板项主键ID';
COMMENT ON COLUMN inventory.inspection_template_item.template_id IS '所属模板ID(inspection_template.template_id)';
COMMENT ON COLUMN inventory.inspection_template_item.item_name IS '检验项名称';
COMMENT ON COLUMN inventory.inspection_template_item.criteria IS '默认判定基准';
COMMENT ON COLUMN inventory.inspection_template_item.sort_order IS '排序号,从0开始';
COMMENT ON COLUMN inventory.inspection_template_item.status IS '状态:1-正常,2-停用';
COMMENT ON COLUMN inventory.inspection_template_item.create_time IS '创建时间';
COMMENT ON COLUMN inventory.inspection_template_item.update_time IS '更新时间';

CREATE INDEX IF NOT EXISTS idx_inspection_template_item_tid ON inventory.inspection_template_item (template_id);

-- ============================================
-- 11. 销售订单追加发货字段(发货操作在销售订单,生产订单联动)
-- ============================================
ALTER TABLE inventory.sales_order ADD COLUMN IF NOT EXISTS shipment_no VARCHAR(50);
ALTER TABLE inventory.sales_order ADD COLUMN IF NOT EXISTS shipment_images VARCHAR(32)[];
ALTER TABLE inventory.sales_order ADD COLUMN IF NOT EXISTS shipment_time TIMESTAMP;

COMMENT ON COLUMN inventory.sales_order.shipment_no IS '发货单号(手填快递/物流单号)';
COMMENT ON COLUMN inventory.sales_order.shipment_images IS '发货图片relation_id列表(VARCHAR数组)';
COMMENT ON COLUMN inventory.sales_order.shipment_time IS '发货时间';

-- ============================================
-- 12. 预置标准模板(生产步骤:排单/备料BOM/制备/制备2;检验:功能/外壳/安全/稳定性)
--     固定ID便于幂等重复执行
-- ============================================
INSERT INTO inventory.production_step_template
    (template_id, template_name, is_default, remark, user_id, status, create_time, update_time)
VALUES
    ('ptpl0000000000000000000000000001', '标准生产步骤', 2, '系统预置:排单-备料BOM-制备-制备2', 'system', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT (template_id) DO NOTHING;

INSERT INTO inventory.production_step_template_item
    (relation_id, template_id, step_name, step_type, sort_order, status, create_time, update_time)
VALUES
    ('psti0000000000000000000000000001', 'ptpl0000000000000000000000000001', '排单', 1, 0, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('psti0000000000000000000000000002', 'ptpl0000000000000000000000000001', '备料BOM', 2, 1, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('psti0000000000000000000000000003', 'ptpl0000000000000000000000000001', '制备', 3, 2, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('psti0000000000000000000000000004', 'ptpl0000000000000000000000000001', '制备2', 3, 3, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT (relation_id) DO NOTHING;

INSERT INTO inventory.inspection_template
    (template_id, template_name, is_default, remark, user_id, status, create_time, update_time)
VALUES
    ('itpl0000000000000000000000000001', '标准检验项目', 2, '系统预置:功能/外壳/安全/稳定性', 'system', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT (template_id) DO NOTHING;

INSERT INTO inventory.inspection_template_item
    (relation_id, template_id, item_name, criteria, sort_order, status, create_time, update_time)
VALUES
    ('itpi0000000000000000000000000001', 'itpl0000000000000000000000000001', '功能检查', '各项功能运行正常,符合设计要求', 0, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('itpi0000000000000000000000000002', 'itpl0000000000000000000000000001', '外壳检查', '外壳无破损/划痕/变形,装配到位', 1, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('itpi0000000000000000000000000003', 'itpl0000000000000000000000000001', '安全检查', '绝缘/接地/防护符合安全规范', 2, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('itpi0000000000000000000000000004', 'itpl0000000000000000000000000001', '稳定性检查', '连续运行稳定,无异常发热/异响', 3, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT (relation_id) DO NOTHING;
