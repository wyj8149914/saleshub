/** 默认规格名称:零件未配置规格时生成的默认 SKU 统一使用该名称 */
export const DEFAULT_SPEC_NAME = '默认规格';

/** 是否默认规格 */
export const isDefaultSpec = (spec: string | null | undefined): boolean => {
  return spec === DEFAULT_SPEC_NAME;
};
