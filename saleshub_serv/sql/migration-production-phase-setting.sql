-- ============================================
-- 生产订单检验/包装阶段设置迁移
-- production_order 新增检验与包装阶段各5个字段(整阶段一份设置,检验项不单独设置):
--   截止日期/负责人/是否添加待办/待办备注/关联待办ID
--   开启待办且负责人+截止日期齐全时自动生成待办(标题:产品名称-工单编号-检验/包装),
--   阶段完成时自动完结待办
-- 创建日期: 2026-12-29
-- ============================================

ALTER TABLE inventory.production_order
    ADD COLUMN IF NOT EXISTS inspection_deadline DATE,
    ADD COLUMN IF NOT EXISTS inspection_owner_user_id VARCHAR(32),
    ADD COLUMN IF NOT EXISTS inspection_add_todo INT NOT NULL DEFAULT 2,
    ADD COLUMN IF NOT EXISTS inspection_todo_remark VARCHAR(200),
    ADD COLUMN IF NOT EXISTS inspection_todo_id VARCHAR(32),
    ADD COLUMN IF NOT EXISTS package_deadline DATE,
    ADD COLUMN IF NOT EXISTS package_owner_user_id VARCHAR(32),
    ADD COLUMN IF NOT EXISTS package_add_todo INT NOT NULL DEFAULT 2,
    ADD COLUMN IF NOT EXISTS package_todo_remark VARCHAR(200),
    ADD COLUMN IF NOT EXISTS package_todo_id VARCHAR(32);

COMMENT ON COLUMN inventory.production_order.inspection_deadline IS '检验阶段截止日期';
COMMENT ON COLUMN inventory.production_order.inspection_owner_user_id IS '检验阶段负责人用户ID';
COMMENT ON COLUMN inventory.production_order.inspection_add_todo IS '检验阶段是否添加待办:1-否,2-是(默认添加,负责人+截止日期齐全后自动生成待办)';
COMMENT ON COLUMN inventory.production_order.inspection_todo_remark IS '检验阶段待办备注(生成待办时写入待办备注,选填)';
COMMENT ON COLUMN inventory.production_order.inspection_todo_id IS '检验阶段关联待办ID(inventory.todo.todo_id)';
COMMENT ON COLUMN inventory.production_order.package_deadline IS '包装阶段截止日期';
COMMENT ON COLUMN inventory.production_order.package_owner_user_id IS '包装阶段负责人用户ID';
COMMENT ON COLUMN inventory.production_order.package_add_todo IS '包装阶段是否添加待办:1-否,2-是(默认添加,负责人+截止日期齐全后自动生成待办)';
COMMENT ON COLUMN inventory.production_order.package_todo_remark IS '包装阶段待办备注(生成待办时写入待办备注,选填)';
COMMENT ON COLUMN inventory.production_order.package_todo_id IS '包装阶段关联待办ID(inventory.todo.todo_id)';
