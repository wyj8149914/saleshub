import { http } from '@/utils/request';
import type {
  QuoteCreatePayload,
  QuoteCreateResult,
  QuoteDetail,
  QuoteListQuery,
  QuotePageData,
  QuotePdfResult,
  QuoteStatusResult,
  QuoteUpdatePayload,
  QuoteUpdateStatusPayload,
} from '@/types/quotation';

/**
 * 报价单模块 API
 * 对应后端 /saleshub/quote/* 接口
 */
export const quoteApi = {
  /** 分页查询报价单列表(支持业务状态/关键字筛选) */
  list(query: QuoteListQuery) {
    return http.get<QuotePageData>('/saleshub/quote/list', { params: query });
  },

  /** 查询报价单详情(含明细行) */
  detail(quote_id: string) {
    return http.get<QuoteDetail>('/saleshub/quote/detail', { params: { quote_id } });
  },

  /** 新建报价单(编号 BJ+日期+当日序号 服务端生成;金额服务端自动计算;客户信息带出快照) */
  create(payload: QuoteCreatePayload) {
    return http.post<QuoteCreateResult>('/saleshub/quote/create', payload);
  },

  /** 修改报价单(已成交报价单仅允许说明类字段;items 传入时整单替换) */
  update(payload: QuoteUpdatePayload) {
    return http.post('/saleshub/quote/update', payload);
  },

  /** 删除报价单(软删除;已成交报价单删除后其生成的销售订单保留) */
  delete(quote_id: string) {
    return http.post('/saleshub/quote/delete', { quote_id });
  },

  /**
   * 业务状态变更:已报价/成交/未成交 间自由切换
   * 标记成交时服务端自动生成销售订单(一单一张;重复成交关联既有订单)
   */
  updateStatus(payload: QuoteUpdateStatusPayload) {
    return http.post<QuoteStatusResult>('/saleshub/quote/updateStatus', payload);
  },

  /** 报价单 PDF 预览/下载(服务端按模板实时渲染,返回 MinIO 地址与文件名) */
  pdf(quote_id: string) {
    return http.get<QuotePdfResult>('/saleshub/quote/pdf', { params: { quote_id } });
  },
};

export default quoteApi;
