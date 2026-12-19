import { http, request } from '@/utils/request';
import type {
  Invoice,
  InvoiceListQuery,
  InvoiceExportQuery,
  InvoiceDetail,
  InvoiceUpdateParams,
  InvoiceUploadResult,
  InvoiceUploadBatchResult,
  InvoiceTaxFileParams,
  InvoiceTaxFileResult,
  InvoiceReimburseParams,
  InvoiceReimburseResult,
  UnboundInvoiceListData,
} from '@/types/invoice';
import type { PaginatedData } from '@/types/inventory';

/** 识别接口超时时间:OCR 识别耗时较长(批量最多 50 个文件、服务端 4 路并发),放宽到 5 分钟 */
const OCR_TIMEOUT = 300000;

/**
 * 发票模块 API
 * 上传识别接口为 multipart/form-data(非 JSON)
 */
export const invoiceApi = {
  /** 分页查询发票列表(仅轻量票面字段) */
  list(query: InvoiceListQuery) {
    return http.get<PaginatedData<Invoice>>('/saleshub/invoice/list', { params: query });
  },

  /**
   * 按列表查询条件导出发票 Excel(不分页,含明细条目:每条明细一行,票面字段纵向合并)
   * 以二进制流返回(responseType blob);服务端出错时返回 JSON,调用方需按 blob.type 区分
   */
  exportExcel(query: InvoiceExportQuery) {
    return request.get<Blob>('/saleshub/invoice/export', {
      params: query,
      responseType: 'blob',
      timeout: 60000,
    });
  },

  /**
   * 按列表查询条件导出发票原始文件 ZIP(不分页)
   * 文件命名:序号_销售方名称(前10字符)_价税合计.扩展名,顺序与 Excel 导出排序一致
   * 以二进制流返回(responseType blob);服务端出错时返回 JSON,调用方需按 blob.type 区分
   */
  exportFiles(query: InvoiceExportQuery) {
    return request.get<Blob>('/saleshub/invoice/exportFiles', {
      params: query,
      responseType: 'blob',
      // 需逐个下载原始文件再打包,耗时比 Excel 导出长,放宽到 2 分钟
      timeout: 120000,
    });
  },

  /** 查询发票详情(含明细条目 items 与原文件预览地址 file_url) */
  detail(invoice_id: string) {
    return http.get<InvoiceDetail>('/saleshub/invoice/detail', { params: { invoice_id } });
  },

  /**
   * 查询未绑定支出费用单的实开进项发票列表(不分页,无 total)
   * 供支出费用单关联发票时下拉/表格选择(仅进项发票);已作废费用单占用的发票会重新出现在列表中
   */
  listUnbound() {
    return http.get<UnboundInvoiceListData>('/saleshub/invoice/unboundList');
  },

  /**
   * 查询未绑定销售订单的销项发票列表(不分页,无 total)
   * 供销售订单关联销项发票时下拉/表格选择;已停用订单占用的发票会重新出现在列表中
   */
  listUnboundOrder() {
    return http.get<UnboundInvoiceListData>('/saleshub/invoice/unboundOrderList');
  },

  /**
   * 单文件上传并识别发票
   * @param file 待识别文件(图片或 PDF,最大 5MB)
   * @param userId 识别用户 ID
   * @param invoiceDirection 进销项方向:1-进项发票,2-销项发票
   * @param invoiceNature 发票性质:1-实开,2-进项抵扣(仅进项发票必传,销项不传)
   * @param invoicePurpose 发票用途:1-办公资产费,2-差旅费,3-成本费,4-接待费,5-快递费(仅进项发票必传,销项不传)
   * @param isCorporate 转账方式:1-非对公,2-对公转账(仅进项发票必传,销项不传)
   */
  upload(
    file: File,
    userId: string,
    invoiceDirection: number,
    invoiceNature?: number,
    invoicePurpose?: number,
    isCorporate?: number,
    tag?: string,
  ) {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('user_id', userId);
    formData.append('invoice_direction', String(invoiceDirection));
    if (invoiceNature) {
      formData.append('invoice_nature', String(invoiceNature));
    }
    if (invoicePurpose) {
      formData.append('invoice_purpose', String(invoicePurpose));
    }
    if (isCorporate) {
      formData.append('is_corporate', String(isCorporate));
    }
    if (tag) {
      formData.append('tag', tag);
    }
    return http.post<InvoiceUploadResult>('/saleshub/invoice/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: OCR_TIMEOUT,
    });
  },

  /**
   * 批量上传并识别发票(最多 50 个文件,所有文件共用同一组识别参数)
   * @param files 待识别文件列表(每个最大 5MB)
   * @param userId 识别用户 ID
   * @param invoiceDirection 进销项方向:1-进项发票,2-销项发票
   * @param invoiceNature 发票性质:1-实开,2-进项抵扣(仅进项发票必传,销项不传)
   * @param invoicePurpose 发票用途:1-办公资产费,2-差旅费,3-成本费,4-接待费,5-快递费(仅进项发票必传,销项不传)
   * @param isCorporate 转账方式:1-非对公,2-对公转账(仅进项发票必传,销项不传)
   */
  uploadBatch(
    files: File[],
    userId: string,
    invoiceDirection: number,
    invoiceNature?: number,
    invoicePurpose?: number,
    isCorporate?: number,
    tag?: string,
  ) {
    const formData = new FormData();
    // 表单字段名必须为 files,可重复追加
    files.forEach((file) => formData.append('files', file));
    formData.append('user_id', userId);
    formData.append('invoice_direction', String(invoiceDirection));
    if (invoiceNature) {
      formData.append('invoice_nature', String(invoiceNature));
    }
    if (invoicePurpose) {
      formData.append('invoice_purpose', String(invoicePurpose));
    }
    if (isCorporate) {
      formData.append('is_corporate', String(isCorporate));
    }
    if (tag) {
      formData.append('tag', tag);
    }
    return http.post<InvoiceUploadBatchResult>('/saleshub/invoice/uploadBatch', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: OCR_TIMEOUT,
    });
  },

  /**
   * 批量报税/取消报税(1~200 条)
   * 服务端整批校验:任一发票不存在/已作废/状态已符合目标时整批拒绝,不做任何更新
   * @param params 发票 ID 列表 + 目标报税状态(1-取消报税,2-报税) + 操作人用户 ID
   */
  taxFile(params: InvoiceTaxFileParams) {
    return http.post<InvoiceTaxFileResult>('/saleshub/invoice/taxFile', params);
  },

  /**
   * 批量报销/取消报销(1~200 条)
   * 服务端整批校验:任一发票不存在/已作废/状态已符合目标时整批拒绝,不做任何更新
   * @param params 发票 ID 列表 + 目标报销状态(1-取消报销,2-报销) + 操作人用户 ID
   */
  reimburse(params: InvoiceReimburseParams) {
    return http.post<InvoiceReimburseResult>('/saleshub/invoice/reimburse', params);
  },

  /**
   * 编辑发票业务属性(OCR 识别的票面字段不可编辑)
   * 可编辑字段仅限:转账方式、发票性质、发票用途、标签;
   * 发票性质与用途仅进项发票可修改(销项发票服务端拒绝),未提供的字段不修改
   * @param params 发票 ID + 可编辑字段 + 操作人用户 ID
   */
  update(params: InvoiceUpdateParams) {
    return http.post('/saleshub/invoice/update', params);
  },

  /**
   * 删除发票(软删除,status 置为作废)
   * 已被正常状态支出费用单关联的发票服务端拒绝删除,需先删除费用单释放
   * @param invoice_id 发票 ID
   */
  delete(invoice_id: string) {
    return http.post('/saleshub/invoice/delete', { invoice_id });
  },
};

export default invoiceApi;
