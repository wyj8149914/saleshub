-- ============================================
-- 生产步骤待办备注迁移
-- production_step 新增 todo_remark 字段:
--   步骤编辑弹窗开启「添加待办」时可填写备注,联动生成待办时写入待办备注;
--   同时待办标题格式调整为「产品名称-生产工单编号-步骤名称」(仅代码变更,无表结构调整)
-- 创建日期: 2026-12-15
-- ============================================

ALTER TABLE inventory.production_step
    ADD COLUMN IF NOT EXISTS todo_remark VARCHAR(200);

COMMENT ON COLUMN inventory.production_step.todo_remark IS '待办备注(add_todo=2生成待办时写入待办备注,选填)';
