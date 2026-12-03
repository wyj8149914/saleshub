/**
 * 分类类型常量(与后端 dto/process.dto.ts 保持一致)
 * 流程分类与经验分类共用 process_category 表,靠该类型区分用途
 */

/** 流程分类(流程预览用) */
export const CATEGORY_TYPE_PROCESS = 1;

/** 经验分类(经验记录用) */
export const CATEGORY_TYPE_EXPERIENCE = 2;
