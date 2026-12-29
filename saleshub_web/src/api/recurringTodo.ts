import { http } from '@/utils/request';
import type {
  RecurringListQuery,
  RecurringCreatePayload,
  RecurringUpdatePayload,
  RecurringSetEnabledPayload,
  RecurringIdPayload,
  RecurringPageData,
  RecurringTodoDetail,
} from '@/types/recurringTodo';

/**
 * 周期待办模块 API(仅管理员)
 * 对应后端 /saleshub/recurringTodo/* 接口;
 * 实例为普通待办,生成后的完成/延期/附件走待办模块接口
 */
export const recurringTodoApi = {
  /** 分页查询周期模板列表(含执行人列表与类型名;含启用与停用) */
  list(query: RecurringListQuery) {
    return http.get<RecurringPageData>('/saleshub/recurringTodo/list', { params: query });
  },

  /** 查询周期模板详情(含执行人列表与已生成实例列表) */
  detail(payload: RecurringIdPayload) {
    return http.get<RecurringTodoDetail>('/saleshub/recurringTodo/detail', { params: payload });
  },

  /** 新建周期模板(创建成功后立即生成当前周期首条实例) */
  create(payload: RecurringCreatePayload) {
    return http.post<{ recurring_id: string }>('/saleshub/recurringTodo/create', payload);
  },

  /** 修改周期模板(变更从下个周期生效;executor_ids 传入时整体替换) */
  update(payload: RecurringUpdatePayload) {
    return http.post('/saleshub/recurringTodo/update', payload);
  },

  /** 周期模板启用状态变更(停用暂停生成可恢复,启用后到期自动补当前周期) */
  setEnabled(payload: RecurringSetEnabledPayload) {
    return http.post('/saleshub/recurringTodo/setEnabled', payload);
  },

  /** 删除周期模板(软删除:停止未来生成,已生成的历史实例保留) */
  delete(payload: RecurringIdPayload) {
    return http.post('/saleshub/recurringTodo/delete', payload);
  },
};

export default recurringTodoApi;
