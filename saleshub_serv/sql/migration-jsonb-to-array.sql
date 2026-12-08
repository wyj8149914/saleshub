-- ============================================
-- 字符串数组字段从 JSONB 改为 VARCHAR[]
-- 适用场景:存 minio_file.relation_id 等 32 位字符串数组的字段,
-- 无按元素查询/单元素更新需求(整读整写),改用原生数组类型更贴切
-- 变更字段:
--   inventory.todo.attachments          待办附件列表(有存量数据,JSONB→VARCHAR[] 转换)
--   inventory.sales_order.shipment_images 发货图片列表(新建列,防御性转换)
-- 约定:
--   后续新增"纯字符串数组"字段直接使用 VARCHAR[],仅结构化对象/对象数组继续用 JSONB
-- 实现说明:
--   ALTER COLUMN TYPE 的 USING 转换表达式中不允许子查询(ARRAY(SELECT ...)),
--   故改用「加临时列→UPDATE 迁移数据→删旧列→重命名」的等价转换,
--   整个过程在单个 DO 块内原子执行
-- 幂等性:
--   通过 information_schema 检查当前列类型,已是数组类型时跳过,可重复执行
-- 创建日期: 2026-12-08
-- ============================================

-- ============================================
-- 1. 待办附件列表:JSONB → VARCHAR(32)[]
--    NULL 保持 NULL,空数组转换为空数组 '{}'
-- ============================================
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'inventory'
          AND table_name = 'todo'
          AND column_name = 'attachments'
          AND data_type = 'jsonb'
    ) THEN
        ALTER TABLE inventory.todo ADD COLUMN attachments_tmp VARCHAR(32)[];
        UPDATE inventory.todo
           SET attachments_tmp = ARRAY(SELECT jsonb_array_elements_text(attachments))
         WHERE attachments IS NOT NULL;
        ALTER TABLE inventory.todo DROP COLUMN attachments;
        ALTER TABLE inventory.todo RENAME COLUMN attachments_tmp TO attachments;
        COMMENT ON COLUMN inventory.todo.attachments
            IS '附件relation_id列表(VARCHAR数组,每项为minio_file.relation_id)';
    END IF;
END $$;

-- ============================================
-- 2. 销售订单发货图片:JSONB → VARCHAR(32)[]
--    列为本迭代新增,正常为 jsonb 或已是数组类型,防御性转换保证幂等
-- ============================================
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'inventory'
          AND table_name = 'sales_order'
          AND column_name = 'shipment_images'
          AND data_type = 'jsonb'
    ) THEN
        ALTER TABLE inventory.sales_order ADD COLUMN shipment_images_tmp VARCHAR(32)[];
        UPDATE inventory.sales_order
           SET shipment_images_tmp = ARRAY(SELECT jsonb_array_elements_text(shipment_images))
         WHERE shipment_images IS NOT NULL;
        ALTER TABLE inventory.sales_order DROP COLUMN shipment_images;
        ALTER TABLE inventory.sales_order RENAME COLUMN shipment_images_tmp TO shipment_images;
        COMMENT ON COLUMN inventory.sales_order.shipment_images
            IS '发货图片relation_id列表(VARCHAR数组)';
    END IF;
END $$;
