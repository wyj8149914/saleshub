/**
 * 经验记录模块类型定义
 * 对应后端 /saleshub/experience/* 接口
 */

/** 经验记录列表条目 */
export interface ExperienceRecordItem {
  experience_id: string;
  category_id: string;
  /** 分类名称，分类已删除时为 null */
  category_name: string | null;
  /** 描述信息 */
  description: string;
  /** 现场图片 relation_id（单张，编辑回填用） */
  image_id: string | null;
  /** 图片预览 URL，文件缺失或无图时为空串 */
  image_url: string;
  /** 记录人姓名，用户不存在时为 null */
  recorder: string | null;
  /** 记录时间（创建时间），格式 YYYY-MM-DD HH:mm:ss */
  create_time: string;
}

/** 经验记录分页数据 */
export interface ExperiencePageData {
  total: number;
  items: ExperienceRecordItem[];
}
