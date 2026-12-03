-- ============================================
-- 发票进销项区分 + 销售订单关联销项发票
-- 1. invoice 新增 invoice_direction 进销项方向(存量发票均为进项,默认1)
-- 2. sales_order 新增 invoice_id 关联销项发票(1:1,同费用单关联模式)
-- 创建日期: 2026-12-03
-- 幂等:可重复执行
-- ============================================

-- ---------- 1. 发票进销项方向 ----------

ALTER TABLE inventory.invoice
    ADD COLUMN IF NOT EXISTS invoice_direction INT NOT NULL DEFAULT 1;

COMMENT ON COLUMN inventory.invoice.invoice_direction IS '进销项方向:1-进项发票(收票,原发票管理全部功能),2-销项发票(开票,仅识别记录)';

-- 进销项+状态组合查询索引(列表页按方向独立查询)
CREATE INDEX IF NOT EXISTS idx_invoice_direction_status ON inventory.invoice (invoice_direction, status);

-- ---------- 2. 销售订单关联销项发票 ----------

ALTER TABLE inventory.sales_order
    ADD COLUMN IF NOT EXISTS invoice_id VARCHAR(32);

COMMENT ON COLUMN inventory.sales_order.invoice_id IS '关联销项发票ID(invoice.invoice_id,1:1,换绑自动释放旧发票)';

-- 按发票反查占用订单的索引(删除/换绑占用校验)
CREATE INDEX IF NOT EXISTS idx_sales_order_invoice_id ON inventory.sales_order (invoice_id);
