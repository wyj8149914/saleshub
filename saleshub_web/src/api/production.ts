import { http } from '@/utils/request';
import type {
  InspectionAddPayload,
  InspectionTemplate,
  InspectionTemplateSavePayload,
  InspectionUpdatePayload,
  MaterialAddPayload,
  PackageCompletePayload,
  PhaseUpdatePayload,
  ProductionCreatePayload,
  ProductionDetail,
  ProductionListQuery,
  ProductionPageData,
  ProductionStockOutPayload,
  ProductionUpdatePayload,
  ShipPayload,
  StepAddPayload,
  StepTemplate,
  StepTemplateSavePayload,
  StepUpdatePayload,
} from '@/types/production';

/**
 * 生产订单模块 API
 * 对应后端 /saleshub/production/* 接口
 */
export const productionApi = {
  // ============ 生产订单 ============

  /** 分页查询生产订单列表(支持状态/关联订单/关键字筛选) */
  list(query: ProductionListQuery) {
    return http.get<ProductionPageData>('/saleshub/production/list', { params: query });
  },

  /** 查询某销售订单名下的生产订单列表(销售订单详情展示用) */
  listByOrder(sales_order_id: string) {
    return http.get<ProductionPageData>('/saleshub/production/listByOrder', {
      params: { sales_order_id },
    });
  },

  /** 查询生产订单详情(产品行/步骤/材料/BOM/检验项/包装材料) */
  detail(production_id: string, user_id?: string) {
    return http.get<ProductionDetail>('/saleshub/production/detail', {
      params: user_id ? { production_id, user_id } : { production_id },
    });
  },

  /** 创建生产订单(仅 admin;一单多产品行;步骤/检验项由模板生成) */
  create(payload: ProductionCreatePayload) {
    return http.post<{ production_id: string; production_no: string }>('/saleshub/production/create', payload);
  },

  /** 编辑生产订单(仅 admin;仅待生产状态;产品行整体替换,备注可选更新) */
  updateProduction(payload: ProductionUpdatePayload) {
    return http.post('/saleshub/production/update', payload);
  },

  /** 删除生产订单(仅 admin;已出库不可删除;关联子数据与未完成待办一并软删) */
  deleteProduction(payload: { user_id: string; production_id: string }) {
    return http.post('/saleshub/production/delete', payload);
  },

  /** 取消生产订单(仅 admin;已出库/已取消不可取消) */
  cancel(payload: { user_id: string; production_id: string }) {
    return http.post('/saleshub/production/cancel', payload);
  },

  /** 销售订单发货(仅 admin;校验关联生产订单全部已出库;回写订单已发货) */
  ship(payload: ShipPayload) {
    return http.post('/saleshub/production/ship', payload);
  },

  /** 生产订单出库(仅 admin;仅待出库状态;明细为零件+规格+仓库分配,出库后订单变为已出库) */
  stockOutOrder(payload: ProductionStockOutPayload) {
    return http.post('/saleshub/production/stockOut', payload);
  },

  // ============ 生产步骤 ============

  /** 新增生产步骤(仅 admin;追加到序列末尾) */
  addStep(payload: StepAddPayload) {
    return http.post('/saleshub/production/step/add', payload);
  },

  /** 修改生产步骤(负责人或 admin;待办自动联动) */
  updateStep(payload: StepUpdatePayload) {
    return http.post('/saleshub/production/step/update', payload);
  },

  /** 完成生产步骤(负责人或 admin;前序须全部完成) */
  completeStep(payload: { user_id: string; step_id: string }) {
    return http.post('/saleshub/production/step/complete', payload);
  },

  /** 删除生产步骤(仅 admin;未完成且订单待生产/生产中) */
  deleteStep(payload: { user_id: string; step_id: string }) {
    return http.post('/saleshub/production/step/delete', payload);
  },

  // ============ 备料补充零件 ============

  /** 新增备料补充零件(步骤负责人或 admin) */
  addStepMaterial(payload: MaterialAddPayload) {
    return http.post('/saleshub/production/step/material/add', payload);
  },

  /** 删除备料补充零件(步骤负责人或 admin) */
  deleteStepMaterial(payload: { user_id: string; material_id: string }) {
    return http.post('/saleshub/production/step/material/delete', payload);
  },

  // ============ 检验 ============

  /** 新增检验项(仅 admin;仅检验中) */
  addInspection(payload: InspectionAddPayload) {
    return http.post('/saleshub/production/inspection/add', payload);
  },

  /** 修改检验项(仅 admin;仅检验中;判定合格/不合格、基准、备注) */
  updateInspection(payload: InspectionUpdatePayload) {
    return http.post('/saleshub/production/inspection/update', payload);
  },

  /** 删除检验项(仅 admin;仅检验中) */
  deleteInspection(payload: { user_id: string; inspection_id: string }) {
    return http.post('/saleshub/production/inspection/delete', payload);
  },

  /** 完成检验(仅 admin;全部合格后进入包装) */
  completeInspection(payload: { user_id: string; production_id: string }) {
    return http.post('/saleshub/production/inspection/complete', payload);
  },

  // ============ 包装 ============

  /** 新增包装材料(仅 admin;仅包装中) */
  addPackageMaterial(payload: MaterialAddPayload) {
    return http.post('/saleshub/production/package/material/add', payload);
  },

  /** 删除包装材料(仅 admin;仅包装中) */
  deletePackageMaterial(payload: { user_id: string; material_id: string }) {
    return http.post('/saleshub/production/package/material/delete', payload);
  },

  /** 完成包装(仅 admin;仅标记完成,材料出库随订单出库统一执行;完成后待出库) */
  completePackage(payload: PackageCompletePayload) {
    return http.post('/saleshub/production/package/complete', payload);
  },

  /**
   * 检验/包装阶段设置(仅 admin;整阶段一份,检验项不单独设置)
   * 检验设置到检验中为止、包装设置到包装中为止可改;开启待办且负责人+截止日期齐全时自动联动待办
   */
  updatePhaseSetting(payload: PhaseUpdatePayload) {
    return http.post('/saleshub/production/phase/update', payload);
  },

  // ============ 生产步骤模板 ============

  /** 查询生产步骤模板列表(含模板项) */
  listStepTemplates() {
    return http.get<{ items: StepTemplate[] }>('/saleshub/production/template/list');
  },

  /** 新建生产步骤模板(仅 admin) */
  createStepTemplate(payload: StepTemplateSavePayload) {
    return http.post('/saleshub/production/template/create', payload);
  },

  /** 修改生产步骤模板(仅 admin;steps 整体替换) */
  updateStepTemplate(payload: StepTemplateSavePayload & { template_id: string }) {
    return http.post('/saleshub/production/template/update', payload);
  },

  /** 删除生产步骤模板(软删除,仅 admin) */
  deleteStepTemplate(payload: { user_id: string; template_id: string }) {
    return http.post('/saleshub/production/template/delete', payload);
  },

  // ============ 检验模板 ============

  /** 查询检验模板列表(含检验项) */
  listInspectionTemplates() {
    return http.get<{ items: InspectionTemplate[] }>('/saleshub/production/inspectionTemplate/list');
  },

  /** 新建检验模板(仅 admin) */
  createInspectionTemplate(payload: InspectionTemplateSavePayload) {
    return http.post('/saleshub/production/inspectionTemplate/create', payload);
  },

  /** 修改检验模板(仅 admin;items 整体替换) */
  updateInspectionTemplate(payload: InspectionTemplateSavePayload & { template_id: string }) {
    return http.post('/saleshub/production/inspectionTemplate/update', payload);
  },

  /** 删除检验模板(软删除,仅 admin) */
  deleteInspectionTemplate(payload: { user_id: string; template_id: string }) {
    return http.post('/saleshub/production/inspectionTemplate/delete', payload);
  },
};

export default productionApi;
