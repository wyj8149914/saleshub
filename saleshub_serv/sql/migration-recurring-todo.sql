-- ============================================
-- 周期待办(周期性自动生成待办)变更语句
-- 包含:周期模板表(recurring_todo)、模板执行人关联表(recurring_todo_executor)、
--       待办主表新增来源模板列(todo.source_recurring_id)
-- 约定:
--   扫描规则:每天检查 今天 >= 下次生成日期,则生成"今天所在周期"的待办实例,
--             并把下次生成日期推进到下一周期首日(该单条规则统一覆盖
--             正常触发/宕机自愈只补当前周期/删除实例不复活/停用跨期启用补当前周期)
--   周期定义:1-每周(周一至周日,截止周日) 2-每月(自然月,截止月末最后一天)
--            3-每季(自然季,1-3月为第1季度,截止季末最后一天) 4-每年(自然年,截止12-31)
--   停用与删除分离:is_enabled=2 暂停生成可恢复;status=2 软删,停止生成且不可恢复,
--                  已生成的历史实例不受影响
-- 创建日期: 2026-12-29
-- ============================================

-- ============================================
-- 1. 周期模板表(管理员维护,仅管理员可增删改停启)
-- ============================================
CREATE TABLE IF NOT EXISTS inventory.recurring_todo (
    recurring_id VARCHAR(32) NOT NULL,
    title VARCHAR(100) NOT NULL,
    type_id VARCHAR(32) NOT NULL,
    cycle_type INT NOT NULL DEFAULT 1,
    priority INT NOT NULL DEFAULT 4,
    next_generate_date DATE NOT NULL,
    is_enabled INT NOT NULL DEFAULT 1,
    remark VARCHAR(500),
    user_id VARCHAR(32) NOT NULL,
    status INT NOT NULL DEFAULT 1,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_recurring_todo PRIMARY KEY (recurring_id),
    CONSTRAINT chk_recurring_todo_cycle CHECK (cycle_type IN (1, 2, 3, 4)),
    CONSTRAINT chk_recurring_todo_priority CHECK (priority IN (1, 2, 3, 4)),
    CONSTRAINT chk_recurring_todo_enabled CHECK (is_enabled IN (1, 2)),
    CONSTRAINT chk_recurring_todo_status CHECK (status IN (1, 2))
);

COMMENT ON TABLE inventory.recurring_todo IS '周期待办模板表(按固定周期自动生成待办实例)';

COMMENT ON COLUMN inventory.recurring_todo.recurring_id IS '周期模板主键ID';
COMMENT ON COLUMN inventory.recurring_todo.title IS '事项名称(生成实例标题的主体,标题=周期标识+事项名称)';
COMMENT ON COLUMN inventory.recurring_todo.type_id IS '待办类型ID(inventory.todo_type.type_id,生成实例照抄)';
COMMENT ON COLUMN inventory.recurring_todo.cycle_type IS '周期:1-每周,2-每月,3-每季,4-每年';
COMMENT ON COLUMN inventory.recurring_todo.priority IS '重要程度:1-重要紧急,2-重要不紧急,3-不重要紧急,4-不重要不紧急(生成实例照抄)';
COMMENT ON COLUMN inventory.recurring_todo.next_generate_date IS '下次生成日期(扫描:今天>=该日期则生成并推进到下一周期首日)';
COMMENT ON COLUMN inventory.recurring_todo.is_enabled IS '是否启用:1-启用,2-停用(停用暂停生成,与软删除分离)';
COMMENT ON COLUMN inventory.recurring_todo.remark IS '备注(选填,生成实例照抄)';
COMMENT ON COLUMN inventory.recurring_todo.user_id IS '创建人用户ID(生成的实例创建人同此)';
COMMENT ON COLUMN inventory.recurring_todo.status IS '状态:1-正常,2-删除(软删停止未来生成,历史实例保留)';
COMMENT ON COLUMN inventory.recurring_todo.create_time IS '创建时间';
COMMENT ON COLUMN inventory.recurring_todo.update_time IS '更新时间';

-- 常用查询索引:扫描按下次生成日期 / 列表按类型
CREATE INDEX IF NOT EXISTS idx_recurring_todo_next_generate ON inventory.recurring_todo (next_generate_date);
CREATE INDEX IF NOT EXISTS idx_recurring_todo_type_id ON inventory.recurring_todo (type_id);

-- ============================================
-- 2. 模板执行人关联表(执行人多选 1~20,生成实例时照抄到 todo_executor)
-- ============================================
CREATE TABLE IF NOT EXISTS inventory.recurring_todo_executor (
    relation_id VARCHAR(32) NOT NULL,
    recurring_id VARCHAR(32) NOT NULL,
    user_id VARCHAR(32) NOT NULL,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_recurring_todo_executor PRIMARY KEY (relation_id),
    CONSTRAINT uk_recurring_todo_executor UNIQUE (recurring_id, user_id)
);

COMMENT ON TABLE inventory.recurring_todo_executor IS '周期待办模板执行人关联表';

COMMENT ON COLUMN inventory.recurring_todo_executor.relation_id IS '关联记录主键ID';
COMMENT ON COLUMN inventory.recurring_todo_executor.recurring_id IS '周期模板ID(inventory.recurring_todo.recurring_id)';
COMMENT ON COLUMN inventory.recurring_todo_executor.user_id IS '执行人用户ID';
COMMENT ON COLUMN inventory.recurring_todo_executor.create_time IS '创建时间';
COMMENT ON COLUMN inventory.recurring_todo_executor.update_time IS '更新时间';

CREATE INDEX IF NOT EXISTS idx_recurring_todo_executor_recurring_id ON inventory.recurring_todo_executor (recurring_id);
CREATE INDEX IF NOT EXISTS idx_recurring_todo_executor_user_id ON inventory.recurring_todo_executor (user_id);

-- ============================================
-- 3. 待办主表新增来源模板列(仅周期自动生成的实例有值,用于列表标识与详情来源)
-- ============================================
ALTER TABLE inventory.todo ADD COLUMN IF NOT EXISTS source_recurring_id VARCHAR(32);

COMMENT ON COLUMN inventory.todo.source_recurring_id IS '来源周期模板ID(inventory.recurring_todo.recurring_id,仅周期自动生成的实例有值)';

CREATE INDEX IF NOT EXISTS idx_todo_source_recurring_id ON inventory.todo (source_recurring_id);
