-- ============================================
-- 经验记录模块增量脚本
-- 包含:流程分类表新增类型字段(category_type)、经验记录表(experience_record)
-- 约定:
--   分类复用 process_category,用 category_type 区分用途:1-流程分类,2-经验分类
--   分类名唯一性限定在正常状态(status=1)且同类型范围内,
--   唯一索引从 (category_name) 升级为 (category_name, category_type)
--   经验记录图片存 minio_file.relation_id 单引用(单张,可选)
--   记录人取创建时登录用户(user_id),记录时间取创建时间(create_time)
-- 前置条件: 建议先执行 migration-process.sql(本脚本用 IF NOT EXISTS 兜底,顺序执行均可)
-- 创建日期: 2026-12-03
-- ============================================

-- ============================================
-- 1. 流程分类表新增类型字段
-- ============================================
ALTER TABLE inventory.process_category
    ADD COLUMN IF NOT EXISTS category_type INT NOT NULL DEFAULT 1;

COMMENT ON COLUMN inventory.process_category.category_type IS '分类类型:1-流程分类,2-经验分类';

-- 分类排序号(同类型内升序排列,新增分类追加到末尾,用于调整 tab 等展示顺序)
ALTER TABLE inventory.process_category
    ADD COLUMN IF NOT EXISTS sort INT NOT NULL DEFAULT 1;

COMMENT ON COLUMN inventory.process_category.sort IS '排序号,同类型内升序排列,新增分类追加到末尾';

-- 分类名唯一索引升级:同类型内唯一(先删旧索引再建,可重复执行)
DROP INDEX IF EXISTS inventory.uk_process_category_name;
CREATE UNIQUE INDEX IF NOT EXISTS uk_process_category_name
    ON inventory.process_category (category_name, category_type)
    WHERE status = 1;
COMMENT ON INDEX inventory.uk_process_category_name IS '分类名称唯一约束(仅正常状态,同类型内)';

-- ============================================
-- 2. 经验记录表(流程管理下的经验沉淀:描述+单张现场图片)
-- ============================================
CREATE TABLE IF NOT EXISTS inventory.experience_record (
    experience_id VARCHAR(32) NOT NULL,
    category_id VARCHAR(32) NOT NULL,
    description VARCHAR(1000) NOT NULL,
    image_id VARCHAR(32),
    user_id VARCHAR(32) NOT NULL,
    status INT NOT NULL DEFAULT 1,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_experience_record PRIMARY KEY (experience_id),
    CONSTRAINT chk_experience_record_status CHECK (status IN (1, 2))
);

COMMENT ON TABLE inventory.experience_record IS '经验记录表';

COMMENT ON COLUMN inventory.experience_record.experience_id IS '经验记录主键ID';
COMMENT ON COLUMN inventory.experience_record.category_id IS '经验分类ID(inventory.process_category.category_id,category_type=2)';
COMMENT ON COLUMN inventory.experience_record.description IS '描述信息';
COMMENT ON COLUMN inventory.experience_record.image_id IS '现场图片minio_file.relation_id(单张,可选)';
COMMENT ON COLUMN inventory.experience_record.user_id IS '记录人用户ID(记录人)';
COMMENT ON COLUMN inventory.experience_record.status IS '状态:1-正常,2-停用';
COMMENT ON COLUMN inventory.experience_record.create_time IS '创建时间(即记录时间)';
COMMENT ON COLUMN inventory.experience_record.update_time IS '更新时间';

CREATE INDEX IF NOT EXISTS idx_experience_record_category_id ON inventory.experience_record (category_id);
COMMENT ON INDEX inventory.idx_experience_record_category_id IS '经验记录按分类查询索引';

CREATE INDEX IF NOT EXISTS idx_experience_record_status ON inventory.experience_record (status);
COMMENT ON INDEX inventory.idx_experience_record_status IS '经验记录状态索引';
