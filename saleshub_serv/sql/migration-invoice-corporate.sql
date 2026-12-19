-- ============================================
-- 发票表新增对公转账标识
-- is_corporate: 1-非对公, 2-对公转账
-- 对公转账发票无需报销,仅非对公发票需要报销;
-- 存量发票默认非对公(保持原有报销跟踪语义),由用户在编辑功能中标记
-- 创建日期: 2026-12-19
-- 幂等:可重复执行
-- ============================================

ALTER TABLE inventory.invoice
    ADD COLUMN IF NOT EXISTS is_corporate INT NOT NULL DEFAULT 1;

COMMENT ON COLUMN inventory.invoice.is_corporate IS '是否对公转账:1-非对公,2-对公转账(对公转账发票无需报销)';

-- 对公标识约束
ALTER TABLE inventory.invoice
    DROP CONSTRAINT IF EXISTS chk_invoice_is_corporate;

ALTER TABLE inventory.invoice
    ADD CONSTRAINT chk_invoice_is_corporate CHECK (is_corporate IN (1, 2));
