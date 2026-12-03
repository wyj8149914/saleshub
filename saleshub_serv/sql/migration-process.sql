-- ============================================
-- 流程管理模块建表语句
-- 包含:流程分类表(process_category)、流程表(process)、流程节点表(process_node)
-- 约定:
--   流程为纯模板知识文档(线性节点序列),不追踪实际执行进度
--   分类名唯一性限定在正常状态(status=1)范围内,用部分唯一索引实现
--   节点图片存 minio_file.relation_id 单引用(单张)
--   节点单独停用后排序号留空洞不重排;流程停用后整体(含节点)不再展示
-- 创建日期: 2026-12-02
-- ============================================

-- ============================================
-- 1. 流程分类表(分类由管理员维护,流程必须归属一个分类)
-- ============================================
CREATE TABLE IF NOT EXISTS inventory.process_category (
    category_id VARCHAR(32) NOT NULL,
    category_name VARCHAR(50) NOT NULL,
    category_type INT NOT NULL DEFAULT 1,
    sort INT NOT NULL DEFAULT 1,
    user_id VARCHAR(32) NOT NULL,
    status INT NOT NULL DEFAULT 1,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_process_category PRIMARY KEY (category_id),
    CONSTRAINT chk_process_category_status CHECK (status IN (1, 2))
);

COMMENT ON TABLE inventory.process_category IS '流程分类表';

COMMENT ON COLUMN inventory.process_category.category_id IS '流程分类主键ID';
COMMENT ON COLUMN inventory.process_category.category_name IS '分类名称,正常状态下同类型内唯一(uk_process_category_name)';
COMMENT ON COLUMN inventory.process_category.category_type IS '分类类型:1-流程分类,2-经验分类';
COMMENT ON COLUMN inventory.process_category.sort IS '排序号,同类型内升序排列,新增分类追加到末尾';
COMMENT ON COLUMN inventory.process_category.user_id IS '创建人用户ID';
COMMENT ON COLUMN inventory.process_category.status IS '状态:1-正常,2-停用';
COMMENT ON COLUMN inventory.process_category.create_time IS '创建时间';
COMMENT ON COLUMN inventory.process_category.update_time IS '更新时间';

-- 分类名正常状态且同类型范围内唯一(部分唯一索引,停用后可重名复用)
CREATE UNIQUE INDEX IF NOT EXISTS uk_process_category_name
    ON inventory.process_category (category_name, category_type)
    WHERE status = 1;
COMMENT ON INDEX inventory.uk_process_category_name IS '分类名称唯一约束(仅正常状态)';

CREATE INDEX IF NOT EXISTS idx_process_category_status ON inventory.process_category (status);
COMMENT ON INDEX inventory.idx_process_category_status IS '分类状态索引';

-- ============================================
-- 2. 流程主表(纯模板知识文档,全局独立,不挂靠产品/订单)
-- ============================================
CREATE TABLE IF NOT EXISTS inventory.process (
    process_id VARCHAR(32) NOT NULL,
    process_name VARCHAR(100) NOT NULL,
    category_id VARCHAR(32) NOT NULL,
    user_id VARCHAR(32) NOT NULL,
    status INT NOT NULL DEFAULT 1,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_process PRIMARY KEY (process_id),
    CONSTRAINT chk_process_status CHECK (status IN (1, 2))
);

COMMENT ON TABLE inventory.process IS '流程主表';

COMMENT ON COLUMN inventory.process.process_id IS '流程主键ID';
COMMENT ON COLUMN inventory.process.process_name IS '流程名称';
COMMENT ON COLUMN inventory.process.category_id IS '流程分类ID(inventory.process_category.category_id)';
COMMENT ON COLUMN inventory.process.user_id IS '创建人用户ID';
COMMENT ON COLUMN inventory.process.status IS '状态:1-正常,2-停用';
COMMENT ON COLUMN inventory.process.create_time IS '创建时间';
COMMENT ON COLUMN inventory.process.update_time IS '更新时间';

CREATE INDEX IF NOT EXISTS idx_process_category_id ON inventory.process (category_id);
COMMENT ON INDEX inventory.idx_process_category_id IS '流程按分类查询索引';

CREATE INDEX IF NOT EXISTS idx_process_status ON inventory.process (status);
COMMENT ON INDEX inventory.idx_process_status IS '流程状态索引';

-- ============================================
-- 3. 流程节点表(流程中的一个步骤:名称+可选说明+单张参考图)
-- ============================================
CREATE TABLE IF NOT EXISTS inventory.process_node (
    node_id VARCHAR(32) NOT NULL,
    process_id VARCHAR(32) NOT NULL,
    node_name VARCHAR(100) NOT NULL,
    description VARCHAR(1000),
    image_id VARCHAR(32),
    sort INT NOT NULL DEFAULT 1,
    user_id VARCHAR(32) NOT NULL,
    status INT NOT NULL DEFAULT 1,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_process_node PRIMARY KEY (node_id),
    CONSTRAINT chk_process_node_status CHECK (status IN (1, 2))
);

COMMENT ON TABLE inventory.process_node IS '流程节点表';

COMMENT ON COLUMN inventory.process_node.node_id IS '流程节点主键ID';
COMMENT ON COLUMN inventory.process_node.process_id IS '所属流程ID(inventory.process.process_id)';
COMMENT ON COLUMN inventory.process_node.node_name IS '节点名称';
COMMENT ON COLUMN inventory.process_node.description IS '节点说明文字(可选)';
COMMENT ON COLUMN inventory.process_node.image_id IS '参考图片minio_file.relation_id(单张,可选)';
COMMENT ON COLUMN inventory.process_node.sort IS '排序号,同一流程内升序排列,新增节点追加到末尾,单独停用后留空洞不重排';
COMMENT ON COLUMN inventory.process_node.user_id IS '创建人用户ID';
COMMENT ON COLUMN inventory.process_node.status IS '状态:1-正常,2-停用';
COMMENT ON COLUMN inventory.process_node.create_time IS '创建时间';
COMMENT ON COLUMN inventory.process_node.update_time IS '更新时间';

CREATE INDEX IF NOT EXISTS idx_process_node_process_id ON inventory.process_node (process_id, status, sort);
COMMENT ON INDEX inventory.idx_process_node_process_id IS '节点按流程查询索引(含状态与排序号)';
