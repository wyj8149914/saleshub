-- ============================================
-- 销售订单客户信息对齐报价单
-- 1. 新增客户档案ID(customer_id)与联系人(contact_name)
-- 2. 字段更名:customer_phone → contact_phone,address → contact_address
-- 3. 存量订单按客户名称回填档案ID与联系人(名称不匹配的保持为空)
-- 创建日期: 2026-12-07
-- ============================================

-- 1. 新增客户档案ID与联系人(存量订单可能无法回填,允许为空)
ALTER TABLE inventory.sales_order ADD COLUMN IF NOT EXISTS customer_id VARCHAR(32);
ALTER TABLE inventory.sales_order ADD COLUMN IF NOT EXISTS contact_name VARCHAR(50);

COMMENT ON COLUMN inventory.sales_order.customer_id IS '客户档案ID(customer.customer_id,存量订单可能为空)';
COMMENT ON COLUMN inventory.sales_order.contact_name IS '联系人(快照,存量订单可能为空)';

-- 2. 字段更名(与报价单客户字段命名一致)
ALTER TABLE inventory.sales_order RENAME COLUMN customer_phone TO contact_phone;
ALTER TABLE inventory.sales_order RENAME COLUMN address TO contact_address;

COMMENT ON COLUMN inventory.sales_order.contact_phone IS '联系方式(快照)';
COMMENT ON COLUMN inventory.sales_order.contact_address IS '联系地址(快照,选填)';

-- 3. 存量订单回填:按客户名称匹配正常状态客户档案,带出档案ID与联系人
UPDATE inventory.sales_order so
SET customer_id = c.customer_id,
    contact_name = c.contact_name
FROM inventory.customer c
WHERE c.customer_name = so.customer_name
  AND c.status = 1
  AND so.customer_id IS NULL;

-- 4. 按客户档案查询订单的常用索引
CREATE INDEX IF NOT EXISTS idx_sales_order_customer_id ON inventory.sales_order (customer_id);
