import { http } from '@/utils/request';
import type { ProcessCategoryListData, ProcessDetailData, ProcessPageData } from '@/types/process';

/**
 * 流程分类模块 API
 * 对应后端 /saleshub/process/category/* 接口
 * 写操作仅管理员可用(后端按 user_id 校验角色)
 */
export const processCategoryApi = {
  /** 查询分类列表(不分页;include_stopped=1 仅管理员生效;category_type 过滤类型,不传返回全部) */
  list(params?: { user_id?: string; include_stopped?: number; category_type?: number }) {
    return http.get<ProcessCategoryListData>('/saleshub/process/category/list', { params });
  },

  /** 新建分类(同类型内分类名唯一,重名时后端返回「分类名称已存在」;category_type 不传默认流程分类) */
  create(payload: { user_id: string; category_name: string; category_type?: number }) {
    return http.post<{ category_id: string }>('/saleshub/process/category/create', payload);
  },

  /** 修改分类名称(仅正常状态分类可改,改名撞上其他正常分类时后端报重名) */
  update(payload: { user_id: string; category_id: string; category_name: string }) {
    return http.post('/saleshub/process/category/update', payload);
  },

  /** 停用分类(软删除;分类下存在正常状态流程时后端阻止) */
  delete(payload: { user_id: string; category_id: string }) {
    return http.post('/saleshub/process/category/delete', payload);
  },

  /** 移动分类(direction: 1-上移,2-下移,与相邻同类型正常分类交换排序号,调整展示顺序) */
  move(payload: { user_id: string; category_id: string; direction: number }) {
    return http.post('/saleshub/process/category/move', payload);
  },

  /** 恢复已停用的分类(已是正常状态时后端幂等成功) */
  restore(payload: { user_id: string; category_id: string }) {
    return http.post('/saleshub/process/category/restore', payload);
  },
};

/**
 * 流程模块 API
 * 对应后端 /saleshub/process/* 接口
 * 写操作仅管理员可用(后端按 user_id 校验角色)
 */
export const processApi = {
  /** 分页查询流程列表(按创建时间降序;支持分类筛选/名称模糊;include_stopped=1 仅管理员生效) */
  list(query: {
    pageIndex: number;
    pageSize: number;
    category_id?: string;
    keyword?: string;
    user_id?: string;
    include_stopped?: number;
  }) {
    return http.get<ProcessPageData>('/saleshub/process/list', { params: query });
  },

  /** 查询流程详情(节点按排序号升序,仅正常节点;含分类名称与图片预览URL) */
  detail(process_id: string) {
    return http.get<ProcessDetailData>('/saleshub/process/detail', {
      params: { process_id },
    });
  },

  /** 新建流程(分类必填且须为正常状态) */
  create(payload: { user_id: string; process_name: string; category_id: string }) {
    return http.post<{ process_id: string }>('/saleshub/process/create', payload);
  },

  /** 修改流程(业务字段可选,仅更新传入字段) */
  update(payload: { user_id: string; process_id: string; process_name?: string; category_id?: string }) {
    return http.post('/saleshub/process/update', payload);
  },

  /** 停用流程(软删除,停用后整体含节点不再展示) */
  delete(payload: { user_id: string; process_id: string }) {
    return http.post('/saleshub/process/delete', payload);
  },

  /** 恢复已停用的流程(已是正常状态时后端幂等成功) */
  restore(payload: { user_id: string; process_id: string }) {
    return http.post('/saleshub/process/restore', payload);
  },

  /** 新增节点(追加到流程末尾;image_id 为 minio_file relation_id,单张可选) */
  createNode(payload: {
    user_id: string;
    process_id: string;
    node_name: string;
    description?: string;
    image_id?: string;
  }) {
    return http.post<{ node_id: string }>('/saleshub/process/node/create', payload);
  },

  /** 修改节点(仅更新传入字段;description/image_id 传空串表示清空) */
  updateNode(payload: {
    user_id: string;
    node_id: string;
    node_name?: string;
    description?: string;
    image_id?: string;
  }) {
    return http.post('/saleshub/process/node/update', payload);
  },

  /** 停用节点(软删除,排序号留空洞不重排) */
  deleteNode(payload: { user_id: string; node_id: string }) {
    return http.post('/saleshub/process/node/delete', payload);
  },

  /** 移动节点(direction: 1-上移,2-下移,与相邻正常节点交换排序号) */
  moveNode(payload: { user_id: string; node_id: string; direction: number }) {
    return http.post('/saleshub/process/node/move', payload);
  },
};

export default processApi;
