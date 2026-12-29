-- ============================================
-- 发票用途新增分类 99-其他
-- invoice_purpose 原有 1~5,新增 99-其他(兜底分类)
-- 同步放宽 chk_invoice_purpose CHECK 约束并更新字段注释
-- 创建日期: 2026-12-29
-- 幂等:可重复执行
-- ============================================

-- 用途约束:先删旧约束再重建,放宽为允许 99-其他
ALTER TABLE inventory.invoice
    DROP CONSTRAINT IF EXISTS chk_invoice_purpose;

ALTER TABLE inventory.invoice
    ADD CONSTRAINT chk_invoice_purpose CHECK (invoice_purpose IN (1, 2, 3, 4, 5, 99));

COMMENT ON COLUMN inventory.invoice.invoice_purpose IS '发票用途:1-办公资产费,2-差旅费,3-成本费,4-接待费,5-快递费,99-其他';
