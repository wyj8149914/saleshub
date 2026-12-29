import { http } from '@/utils/request';
import type { DashboardStatsData, DashboardStatsQuery } from '@/types/dashboard';

/**
 * 数据看板模块 API
 * 对应后端 /saleshub/stats/* 接口
 */
export const dashboardApi = {
  /** 查询看板统计:一次返回发票(进销项+用途拆分)/支出(合计+分类拆分)/收入(订单收款)与四条趋势序列 */
  stats(query: DashboardStatsQuery) {
    return http.get<DashboardStatsData>('/saleshub/stats/dashboard', { params: query });
  },
};

export default dashboardApi;
