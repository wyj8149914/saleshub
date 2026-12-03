import { http } from '@/utils/request';
import type { ExperiencePageData } from '@/types/experience';

/**
 * 经验记录模块 API
 * 对应后端 /saleshub/experience/* 接口
 * 所有人可增删改(后端无管理员限制)
 */
export const experienceApi = {
  /** 分页查询经验记录列表(只查正常状态,按记录时间降序;支持分类筛选/描述关键字模糊) */
  list(query: { pageIndex: number; pageSize: number; category_id?: string; keyword?: string }) {
    return http.get<ExperiencePageData>('/saleshub/experience/list', { params: query });
  },

  /** 新建经验记录(分类必须是经验分类;记录人取 user_id,记录时间取创建时间) */
  create(payload: { user_id: string; category_id: string; description: string; image_id?: string }) {
    return http.post<{ experience_id: string }>('/saleshub/experience/create', payload);
  },

  /** 修改经验记录(仅更新传入字段;image_id 传空串表示清空图片) */
  update(payload: {
    user_id: string;
    experience_id: string;
    category_id?: string;
    description?: string;
    image_id?: string;
  }) {
    return http.post('/saleshub/experience/update', payload);
  },

  /** 删除经验记录(软删除,列表不再展示) */
  delete(payload: { user_id: string; experience_id: string }) {
    return http.post('/saleshub/experience/delete', payload);
  },
};
