-- ============================================
-- 合同管理功能迁移脚本
-- 新增:合同表(inventory.contract)、合同明细表(inventory.contract_item,仅收入类)
-- 合同分类:1-收入,2-支出,3-人力,4-资产,5-其他
-- 合同编号格式:{年份}{前缀}-{4位年度序号}(如2026SR-1001),
--   前缀 收入SR/支出ZC/人力RL/资产ZA/其他QT,按(前缀,年份)从1001递增、跨年重置;
--   资产ZA避免与支出ZC拼音撞车;与现有单据编号(前缀+日期+当日序号)格式刻意并存
-- 合同状态与软删除分离:status(1-正常,2-停用)承担软删除,
--   contract_status(1-执行中,2-已终止)为业务状态,手动切换
-- 创建日期: 2026-12-14
-- ============================================

-- 1. 合同表(公共列 + 分类专属可空列,不按分类建多表)
CREATE TABLE IF NOT EXISTS inventory.contract (
    contract_id VARCHAR(32) NOT NULL,
    contract_no VARCHAR(20) NOT NULL,
    category INT NOT NULL,
    sub_type VARCHAR(50),
    description VARCHAR(200) NOT NULL,
    sign_date DATE NOT NULL,
    user_id VARCHAR(32) NOT NULL,
    counterparty VARCHAR(100),
    contact_name VARCHAR(50),
    contact_phone VARCHAR(20),
    prepay_amount NUMERIC(12, 2),
    final_amount NUMERIC(12, 2),
    total_amount NUMERIC(12, 2),
    invoice_ids VARCHAR(32)[],
    invoice_requirement VARCHAR(200),
    end_date DATE,
    planned_end_date DATE,
    remind_date DATE,
    is_invoiced INT,
    remit_type INT,
    is_invoice_received INT,
    is_electronic INT NOT NULL DEFAULT 1,
    is_paper INT NOT NULL DEFAULT 1,
    attachments VARCHAR(32)[],
    remark VARCHAR(500),
    contract_status INT NOT NULL DEFAULT 1,
    status INT NOT NULL DEFAULT 1,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_contract PRIMARY KEY (contract_id),
    CONSTRAINT uk_contract_no UNIQUE (contract_no),
    CONSTRAINT chk_contract_category CHECK (category IN (1, 2, 3, 4, 5)),
    CONSTRAINT chk_contract_amounts CHECK (
        (prepay_amount IS NULL OR prepay_amount >= 0)
        AND (final_amount IS NULL OR final_amount >= 0)
        AND (total_amount IS NULL OR total_amount >= 0)
    ),
    CONSTRAINT chk_contract_yesno CHECK (
        (is_invoiced IS NULL OR is_invoiced IN (1, 2))
        AND (remit_type IS NULL OR remit_type IN (1, 2))
        AND (is_invoice_received IS NULL OR is_invoice_received IN (1, 2))
        AND is_electronic IN (1, 2)
        AND is_paper IN (1, 2)
    ),
    CONSTRAINT chk_contract_biz_status CHECK (contract_status IN (1, 2)),
    CONSTRAINT chk_contract_status CHECK (status IN (1, 2))
);

COMMENT ON TABLE inventory.contract IS '合同表(五类合同统一台账:公共列+分类专属可空列)';

COMMENT ON COLUMN inventory.contract.contract_id IS '合同主键ID';
COMMENT ON COLUMN inventory.contract.contract_no IS '合同编号,格式{年份}{前缀}-{4位年度序号}(如2026SR-1001),系统生成不可改';
COMMENT ON COLUMN inventory.contract.category IS '合同分类:1-收入,2-支出,3-人力,4-资产,5-其他(创建后不可改,决定编号前缀与字段组)';
COMMENT ON COLUMN inventory.contract.sub_type IS '子类型,分类下固定枚举可空(如收入:销售合同/服务或咨询合同/框架协议与订单/代理分销)';
COMMENT ON COLUMN inventory.contract.description IS '描述(合同名称/摘要)';
COMMENT ON COLUMN inventory.contract.sign_date IS '签订日期';
COMMENT ON COLUMN inventory.contract.user_id IS '创建人用户ID';
COMMENT ON COLUMN inventory.contract.counterparty IS '对方单位(收入/支出类,自由文本不关联客户档案)';
COMMENT ON COLUMN inventory.contract.contact_name IS '联系人(收入/支出类)';
COMMENT ON COLUMN inventory.contract.contact_phone IS '联系方式(收入/支出类)';
COMMENT ON COLUMN inventory.contract.prepay_amount IS '预付金额(收入/支出类,与终付/总额独立不校验加总)';
COMMENT ON COLUMN inventory.contract.final_amount IS '终付金额(收入/支出类)';
COMMENT ON COLUMN inventory.contract.total_amount IS '合同总额含税(收入/支出类)';
COMMENT ON COLUMN inventory.contract.invoice_ids IS '关联发票ID数组(invoice.invoice_id,收入绑销项/支出绑进项,纯引用不改发票状态;同一发票至多被一个合同绑定,应用层约束)';
COMMENT ON COLUMN inventory.contract.invoice_requirement IS '发票要求(收入类,自由文本,如:1%专票)';
COMMENT ON COLUMN inventory.contract.end_date IS '终止日期(收入/支出类,实际终止日)';
COMMENT ON COLUMN inventory.contract.planned_end_date IS '预结束日(收入类,预计履行结束日,与终止日期独立)';
COMMENT ON COLUMN inventory.contract.remind_date IS '预催款日期(收入类,进入15天窗口前端显示催款提醒)';
COMMENT ON COLUMN inventory.contract.is_invoiced IS '是否开票(收入类):1-否,2-是';
COMMENT ON COLUMN inventory.contract.remit_type IS '汇款方式(支出类):1-对公,2-报销';
COMMENT ON COLUMN inventory.contract.is_invoice_received IS '是否收票(支出类):1-否,2-是';
COMMENT ON COLUMN inventory.contract.is_electronic IS '是否电子合同:1-否,2-是';
COMMENT ON COLUMN inventory.contract.is_paper IS '是否纸质合同:1-否,2-是';
COMMENT ON COLUMN inventory.contract.attachments IS '附件文件ID数组(minio_file.relation_id,不设张数上限)';
COMMENT ON COLUMN inventory.contract.remark IS '备注';
COMMENT ON COLUMN inventory.contract.contract_status IS '合同状态:1-执行中,2-已终止(独立于软删除,手动切换)';
COMMENT ON COLUMN inventory.contract.status IS '状态:1-正常,2-停用(软删除)';
COMMENT ON COLUMN inventory.contract.create_time IS '创建时间';
COMMENT ON COLUMN inventory.contract.update_time IS '更新时间';

CREATE INDEX IF NOT EXISTS idx_contract_category ON inventory.contract (category);
CREATE INDEX IF NOT EXISTS idx_contract_sign_date ON inventory.contract (sign_date);
CREATE INDEX IF NOT EXISTS idx_contract_contract_status ON inventory.contract (contract_status);
CREATE INDEX IF NOT EXISTS idx_contract_user_id ON inventory.contract (user_id);

-- 2. 合同明细表(仅收入类;产品名称/产品编码/SN码全部手填,不关联产品库,无数量/单价)
CREATE TABLE IF NOT EXISTS inventory.contract_item (
    item_id VARCHAR(32) NOT NULL,
    contract_id VARCHAR(32) NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    product_name VARCHAR(100) NOT NULL,
    product_code VARCHAR(100),
    sn_codes VARCHAR(100)[],
    status INT NOT NULL DEFAULT 1,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_contract_item PRIMARY KEY (item_id)
);

COMMENT ON TABLE inventory.contract_item IS '合同明细表(仅收入类)';

COMMENT ON COLUMN inventory.contract_item.item_id IS '合同明细主键ID';
COMMENT ON COLUMN inventory.contract_item.contract_id IS '所属合同ID(contract.contract_id)';
COMMENT ON COLUMN inventory.contract_item.sort_order IS '排序号,从0开始按填写顺序';
COMMENT ON COLUMN inventory.contract_item.product_name IS '产品名称(行内必填)';
COMMENT ON COLUMN inventory.contract_item.product_code IS '产品编码(选填,自由文本)';
COMMENT ON COLUMN inventory.contract_item.sn_codes IS 'SN码数组(选填,前端逐个录入)';
COMMENT ON COLUMN inventory.contract_item.status IS '状态:1-正常,2-停用(编辑整单替换时旧行置停用)';
COMMENT ON COLUMN inventory.contract_item.create_time IS '创建时间';
COMMENT ON COLUMN inventory.contract_item.update_time IS '更新时间';

CREATE INDEX IF NOT EXISTS idx_contract_item_contract_id ON inventory.contract_item (contract_id);
