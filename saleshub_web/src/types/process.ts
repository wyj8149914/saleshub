/**
 * 流程管理模块类型定义
 * 对应后端 /saleshub/process/* 接口
 */

/** 流程分类 */
export interface ProcessCategory {
  category_id: string;
  category_name: string;
  /** 分类类型：1-流程分类，2-经验分类 */
  category_type: number;
  /** 状态：1-正常，2-停用 */
  status: number;
  create_time: string;
}

/** 流程分类列表数据 */
export interface ProcessCategoryListData {
  items: ProcessCategory[];
}

/** 流程列表条目 */
export interface ProcessListItem {
  process_id: string;
  process_name: string;
  category_id: string;
  category_name: string | null;
  /** 状态：1-正常，2-停用 */
  status: number;
  create_time: string;
}

/** 流程分页数据 */
export interface ProcessPageData {
  total: number;
  items: ProcessListItem[];
}

/** 流程详情中的节点 */
export interface ProcessNodeItem {
  node_id: string;
  node_name: string;
  description: string | null;
  /** 参考图片 relation_id（单张，编辑回填用） */
  image_id: string | null;
  /** 预览 URL，文件缺失或无图时为空串 */
  image_url: string;
  sort: number;
}

/** 流程详情数据 */
export interface ProcessDetailData {
  process_id: string;
  process_name: string;
  category_id: string;
  category_name: string | null;
  create_time: string;
  nodes: ProcessNodeItem[];
}
