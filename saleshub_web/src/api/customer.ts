import { http } from '@/utils/request';
import type {
  CustomerCreatePayload,
  CustomerListQuery,
  CustomerPageData,
  CustomerUpdatePayload,
  CustomerUpdateStatusPayload,
} from '@/types/quotation';

/**
 * 客户档案模块 API
 * 对应后端 /saleshub/customer/* 接口
 */
export const customerApi = {
  /** 分页查询客户档案列表(默认只查正常状态,status=2 查停用列表,keyword 名称/电话模糊) */
  list(query: CustomerListQuery) {
    return http.get<CustomerPageData>('/saleshub/customer/list', { params: query });
  },

  /** 新建客户档案(报价单等销售单据的客户主数据) */
  create(payload: CustomerCreatePayload) {
    return http.post<{ customer_id: string }>('/saleshub/customer/create', payload);
  },

  /** 修改客户档案(仅更新传入字段;不影响历史报价单快照) */
  update(payload: CustomerUpdatePayload) {
    return http.post('/saleshub/customer/update', payload);
  },

  /** 停用/启用客户档案(无物理删除;停用后不出现在新建报价单的客户下拉中) */
  updateStatus(payload: CustomerUpdateStatusPayload) {
    return http.post('/saleshub/customer/updateStatus', payload);
  },
};

export default customerApi;
