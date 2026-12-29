/** 看板统计查询参数 */
export interface DashboardStatsQuery {
  /** 统计起始日期(含当天),YYYY-MM-DD */
  start_date: string;
  /** 统计截止日期(含当天),YYYY-MM-DD */
  end_date: string;
}

/** 数量与金额汇总(看板卡片通用结构) */
export interface DashboardCountAmount {
  /** 单据数量 */
  count: number;
  /** 金额合计(元) */
  total_amount: number;
}

/** 进项发票按用途拆分行(invoice_purpose 为 null 表示未分类) */
export interface DashboardPurposeBreakdown {
  invoice_purpose: number | null;
  count: number;
  total_amount: number;
}

/** 支出按费用分类拆分行(category 为 null 表示未分类) */
export interface DashboardCategoryBreakdown {
  category: number | null;
  count: number;
  total_amount: number;
}

/** 看板趋势数据(各序列与 buckets 一一对应,无数据桶为 0) */
export interface DashboardTrend {
  /** 分组粒度:day-按天,month-按月 */
  granularity: 'day' | 'month';
  /** 分组桶标识序列(按天 YYYY-MM-DD / 按月 YYYY-MM) */
  buckets: string[];
  /** 收入趋势(订单金额) */
  income: number[];
  /** 支出趋势(费用单金额) */
  expense: number[];
  /** 进项发票趋势(价税合计) */
  invoice_input: number[];
  /** 销项发票趋势(价税合计) */
  invoice_output: number[];
}

/** 看板统计数据(GET /saleshub/stats/dashboard 响应 datas) */
export interface DashboardStatsData {
  /** 发票板块:进销项汇总 + 进项按用途拆分 */
  invoice: {
    input: DashboardCountAmount;
    output: DashboardCountAmount;
    by_purpose: DashboardPurposeBreakdown[];
  };
  /** 支出板块:合计 + 按费用分类拆分 */
  expense: {
    total_amount: number;
    count: number;
    by_category: DashboardCategoryBreakdown[];
  };
  /** 收入板块:订单金额/已收款/未收款 + 订单数量 */
  income: {
    order_amount: number;
    received_amount: number;
    unreceived_amount: number;
    order_count: number;
  };
  /** 趋势板块 */
  trend: DashboardTrend;
}
