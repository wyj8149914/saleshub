-- ============================================
-- 报价单功能迁移脚本
-- 新增:客户档案表(inventory.customer)、报价单表(inventory.quotation)、
--      报价明细表(inventory.quotation_item)
-- 变更:销售订单表新增来源报价单列 quote_id(成交幂等标记),交货日期放宽为可空
-- 报价单业务状态:1-已报价,2-成交(自动生成销售订单),3-未成交
-- 报价单编号格式:BJ+8位日期+3位当日递增(如BJ20261204001)
-- 创建日期: 2026-12-04
-- ============================================

-- 1. 客户档案表(报价单/后续业务的客户主数据)
CREATE TABLE IF NOT EXISTS inventory.customer (
    customer_id VARCHAR(32) NOT NULL,
    customer_name VARCHAR(100) NOT NULL,
    contact_name VARCHAR(50) NOT NULL,
    contact_phone VARCHAR(20) NOT NULL,
    address VARCHAR(255),
    remark VARCHAR(500),
    status INT NOT NULL DEFAULT 1,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_customer PRIMARY KEY (customer_id),
    CONSTRAINT chk_customer_status CHECK (status IN (1, 2))
);

COMMENT ON TABLE inventory.customer IS '客户档案表';

COMMENT ON COLUMN inventory.customer.customer_id IS '客户档案主键ID';
COMMENT ON COLUMN inventory.customer.customer_name IS '客户名称,全局唯一(含停用)';
COMMENT ON COLUMN inventory.customer.contact_name IS '联系人';
COMMENT ON COLUMN inventory.customer.contact_phone IS '联系方式';
COMMENT ON COLUMN inventory.customer.address IS '客户地址(选填,报价单PDF展示用)';
COMMENT ON COLUMN inventory.customer.remark IS '备注';
COMMENT ON COLUMN inventory.customer.status IS '状态:1-正常,2-停用';
COMMENT ON COLUMN inventory.customer.create_time IS '创建时间';
COMMENT ON COLUMN inventory.customer.update_time IS '更新时间';

CREATE INDEX IF NOT EXISTS idx_customer_status ON inventory.customer (status);

CREATE UNIQUE INDEX IF NOT EXISTS uk_customer_name ON inventory.customer (customer_name);

-- 2. 报价单表(客户信息为创建时的快照冗余,客户档案后续变更不影响历史单据)
CREATE TABLE IF NOT EXISTS inventory.quotation (
    quote_id VARCHAR(32) NOT NULL,
    quote_no VARCHAR(50) NOT NULL,
    customer_id VARCHAR(32) NOT NULL,
    customer_name VARCHAR(100) NOT NULL,
    customer_address VARCHAR(255),
    contact_name VARCHAR(50) NOT NULL,
    contact_phone VARCHAR(20) NOT NULL,
    quote_date DATE NOT NULL,
    delivery_note VARCHAR(500),
    invoice_note VARCHAR(500),
    valid_days INT NOT NULL DEFAULT 15,
    total_amount NUMERIC(12, 2) NOT NULL,
    biz_status INT NOT NULL DEFAULT 1,
    pdf_file_id VARCHAR(32),
    user_id VARCHAR(32) NOT NULL,
    status INT NOT NULL DEFAULT 1,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_quotation PRIMARY KEY (quote_id),
    CONSTRAINT uk_quotation_no UNIQUE (quote_no),
    CONSTRAINT chk_quotation_amount CHECK (total_amount >= 0),
    CONSTRAINT chk_quotation_biz_status CHECK (biz_status IN (1, 2, 3)),
    CONSTRAINT chk_quotation_status CHECK (status IN (1, 2)),
    CONSTRAINT chk_quotation_valid_days CHECK (valid_days >= 1)
);

COMMENT ON TABLE inventory.quotation IS '报价单表';

COMMENT ON COLUMN inventory.quotation.quote_id IS '报价单主键ID';
COMMENT ON COLUMN inventory.quotation.quote_no IS '报价单编号,格式BJ+8位日期+3位当日递增(如BJ20261204001)';
COMMENT ON COLUMN inventory.quotation.customer_id IS '客户档案ID(customer.customer_id)';
COMMENT ON COLUMN inventory.quotation.customer_name IS '客户名称(创建时快照)';
COMMENT ON COLUMN inventory.quotation.customer_address IS '客户地址(创建时快照,选填)';
COMMENT ON COLUMN inventory.quotation.contact_name IS '联系人(创建时快照)';
COMMENT ON COLUMN inventory.quotation.contact_phone IS '联系方式(创建时快照)';
COMMENT ON COLUMN inventory.quotation.quote_date IS '报价日期,默认当天';
COMMENT ON COLUMN inventory.quotation.delivery_note IS '相关说明(货期,如:货期7天内)';
COMMENT ON COLUMN inventory.quotation.invoice_note IS '相关开票说明(如:以上报价为含1%普/专票,含运费)';
COMMENT ON COLUMN inventory.quotation.valid_days IS '报价有效期天数,默认15';
COMMENT ON COLUMN inventory.quotation.total_amount IS '报价总金额(明细自动合计)';
COMMENT ON COLUMN inventory.quotation.biz_status IS '业务状态:1-已报价,2-成交(自动生成销售订单),3-未成交';
COMMENT ON COLUMN inventory.quotation.pdf_file_id IS '最近一次生成的PDF文件ID(minio_file.relation_id)';
COMMENT ON COLUMN inventory.quotation.user_id IS '创建人用户ID';
COMMENT ON COLUMN inventory.quotation.status IS '状态:1-正常,2-停用(软删除)';
COMMENT ON COLUMN inventory.quotation.create_time IS '创建时间';
COMMENT ON COLUMN inventory.quotation.update_time IS '更新时间';

CREATE INDEX IF NOT EXISTS idx_quotation_biz_status ON inventory.quotation (biz_status);
CREATE INDEX IF NOT EXISTS idx_quotation_user_id ON inventory.quotation (user_id);
CREATE INDEX IF NOT EXISTS idx_quotation_customer_id ON inventory.quotation (customer_id);
CREATE INDEX IF NOT EXISTS idx_quotation_quote_date ON inventory.quotation (quote_date);

-- 3. 报价明细表(产品/规格为自由文本,不关联产品库)
CREATE TABLE IF NOT EXISTS inventory.quotation_item (
    item_id VARCHAR(32) NOT NULL,
    quote_id VARCHAR(32) NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    product_name VARCHAR(100) NOT NULL,
    spec1 VARCHAR(200),
    spec2 VARCHAR(200),
    unit VARCHAR(20),
    quantity INT NOT NULL,
    price NUMERIC(12, 2) NOT NULL,
    amount NUMERIC(12, 2) NOT NULL,
    remark VARCHAR(500),
    status INT NOT NULL DEFAULT 1,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_quotation_item PRIMARY KEY (item_id),
    CONSTRAINT chk_quotation_item_quantity CHECK (quantity >= 1),
    CONSTRAINT chk_quotation_item_price CHECK (price >= 0),
    CONSTRAINT chk_quotation_item_amount CHECK (amount >= 0)
);

COMMENT ON TABLE inventory.quotation_item IS '报价明细表';

COMMENT ON COLUMN inventory.quotation_item.item_id IS '报价明细主键ID';
COMMENT ON COLUMN inventory.quotation_item.quote_id IS '所属报价单ID(quotation.quote_id)';
COMMENT ON COLUMN inventory.quotation_item.sort_order IS '排序号,从0开始按填写顺序';
COMMENT ON COLUMN inventory.quotation_item.product_name IS '产品名称';
COMMENT ON COLUMN inventory.quotation_item.spec1 IS '详情规格1(选填)';
COMMENT ON COLUMN inventory.quotation_item.spec2 IS '详情规格2(选填)';
COMMENT ON COLUMN inventory.quotation_item.unit IS '单位(如:片/件)';
COMMENT ON COLUMN inventory.quotation_item.quantity IS '数量';
COMMENT ON COLUMN inventory.quotation_item.price IS '单价';
COMMENT ON COLUMN inventory.quotation_item.amount IS '行金额(数量*单价,服务端计算)';
COMMENT ON COLUMN inventory.quotation_item.remark IS '行备注';
COMMENT ON COLUMN inventory.quotation_item.status IS '状态:1-正常,2-停用(编辑整单替换时旧行置停用)';
COMMENT ON COLUMN inventory.quotation_item.create_time IS '创建时间';
COMMENT ON COLUMN inventory.quotation_item.update_time IS '更新时间';

CREATE INDEX IF NOT EXISTS idx_quotation_item_quote_id ON inventory.quotation_item (quote_id);

-- 4. 销售订单表变更:新增来源报价单列,交货日期放宽为可空(成交自动生成时留空)
ALTER TABLE inventory.sales_order ADD COLUMN IF NOT EXISTS quote_id VARCHAR(32);
COMMENT ON COLUMN inventory.sales_order.quote_id IS '来源报价单ID(quotation.quote_id,成交自动生成,幂等标记)';
ALTER TABLE inventory.sales_order ALTER COLUMN delivery_date DROP NOT NULL;
COMMENT ON COLUMN inventory.sales_order.delivery_date IS '预交货日期(报价单成交自动生成时为空,待订单侧维护)';
-- 幂等兜底:同一报价单至多生成一张正常订单
CREATE UNIQUE INDEX IF NOT EXISTS uk_sales_order_quote_id ON inventory.sales_order (quote_id) WHERE quote_id IS NOT NULL;
