import { http } from '@/utils/request';
import type {
  ContractBindInvoicePayload,
  ContractCreatePayload,
  ContractCreateResult,
  ContractDetail,
  ContractListQuery,
  ContractPageData,
  ContractUnboundInvoiceListData,
  ContractUnboundInvoiceQuery,
  ContractUpdatePayload,
  ContractUpdateStatusPayload,
} from '@/types/contract';

/**
 * 合同管理模块 API
 * 对应后端 /saleshub/contract/* 接口
 */
export const contractApi = {
  /** 分页查询合同列表(分类必传;支持合同状态/关键字筛选,按签订日期降序) */
  list(query: ContractListQuery) {
    return http.get<ContractPageData>('/saleshub/contract/list', { params: query });
  },

  /** 查询合同详情(收入类含明细行;附件含可预览地址;已绑发票返回摘要) */
  detail(contract_id: string) {
    return http.get<ContractDetail>('/saleshub/contract/detail', { params: { contract_id } });
  },

  /** 新建合同(编号 年份+前缀-4位年度序号 服务端生成;合同状态初始为执行中) */
  create(payload: ContractCreatePayload) {
    return http.post<ContractCreateResult>('/saleshub/contract/create', payload);
  },

  /** 修改合同(分类/编号不可改;items 传入整单替换明细;attachments 传入整组替换) */
  update(payload: ContractUpdatePayload) {
    return http.post('/saleshub/contract/update', payload);
  },

  /** 删除合同(软删除;已绑发票关联随数据保留) */
  delete(payload: { user_id: string; contract_id: string }) {
    return http.post('/saleshub/contract/delete', payload);
  },

  /** 合同状态变更(执行中/已终止手动切换,同状态幂等成功) */
  updateStatus(payload: ContractUpdateStatusPayload) {
    return http.post('/saleshub/contract/updateStatus', payload);
  },

  /** 分页查询未绑定合同的可关联发票列表(收入查销项/支出查进项,已排除被任何正常合同绑定的发票) */
  listUnboundInvoices(query: ContractUnboundInvoiceQuery) {
    return http.get<ContractUnboundInvoiceListData>('/saleshub/contract/unboundInvoiceList', {
      params: query,
    });
  },

  /** 绑定发票(收入绑销项/支出绑进项;纯引用不改发票状态;已被其他合同绑定的发票服务端拦截) */
  bindInvoice(payload: ContractBindInvoicePayload) {
    return http.post('/saleshub/contract/bindInvoice', payload);
  },

  /** 解绑发票(移除指定关联,未绑定的幂等跳过) */
  unbindInvoice(payload: ContractBindInvoicePayload) {
    return http.post('/saleshub/contract/unbindInvoice', payload);
  },
};

export type { ContractCreateResult };
