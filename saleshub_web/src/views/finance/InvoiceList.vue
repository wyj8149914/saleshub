<template>
  <div class="page">
    <div class="page-head">
      <!-- 第一行:搜索条件与查询/重置 -->
      <a-space :size="12" wrap>
        <a-select
          v-model:value="filterPurpose"
          placeholder="发票用途"
          allow-clear
          style="width: 130px"
          :options="purposeOptions"
          @change="handleSearch"
        />

        <a-input-number
          v-model:value="filterAmount"
          placeholder="价税合计"
          :min="0"
          :precision="2"
          style="width: 140px"
          @press-enter="handleSearch"
        />
        <a-select
          v-model:value="filterTaxStatus"
          placeholder="报税状态"
          allow-clear
          style="width: 110px"
          :options="taxStatusOptions"
          @change="handleSearch"
        />

        <a-select
          v-model:value="filterReimburseStatus"
          placeholder="报销状态"
          allow-clear
          style="width: 110px"
          :options="reimburseStatusOptions"
          @change="handleSearch"
        />

        <a-select
          v-model:value="filterCorporate"
          placeholder="转账方式"
          allow-clear
          style="width: 120px"
          :options="corporateOptions"
          @change="handleSearch"
        />

        <a-range-picker v-model:value="filterDateRange" format="YYYY-MM-DD" value-format="YYYY-MM-DD" />

        <a-input
          v-model:value="filterKeyword"
          placeholder="发票号码/销售方/购买方"
          style="width: 240px"
          allow-clear
          @search="handleSearch"
        />

        <a-input v-model:value="filterTag" placeholder="标签" style="width: 140px" allow-clear @search="handleSearch" />

        <a-button type="primary" @click="handleSearch">查询</a-button>
        <a-button @click="handleReset">重置</a-button>
      </a-space>

      <!-- 第二行:批量报税/取消报税、批量报销/取消报销(需先勾选发票)与单个/批量识别 -->
      <a-space :size="12" wrap class="action-buttons">
        <a-button type="primary" @click="openUpload('single')">
          <template #icon><FileAddOutlined /></template>
          单个识别
        </a-button>
        <a-button type="primary" @click="openUpload('batch')">
          <template #icon><FolderAddOutlined /></template>
          批量识别
        </a-button>
        <a-button type="primary" :loading="exporting" @click="handleExport">
          <template #icon><DownloadOutlined /></template>
          导出Excel
        </a-button>
        <a-button type="primary" :loading="filesExporting" @click="handleExportFiles">
          <template #icon><FileZipOutlined /></template>
          导出文件
        </a-button>
        <a-button type="primary" :disabled="!hasSelection" @click="handleTaxFile(InvoiceTaxStatus.FILED)">
          <template #icon><CheckCircleOutlined /></template>
          批量报税
        </a-button>
        <a-button type="primary" :disabled="!hasSelection" @click="handleTaxFile(InvoiceTaxStatus.NOT_FILED)">
          <template #icon><CloseCircleOutlined /></template>
          取消报税
        </a-button>
        <a-button type="primary" :disabled="!hasSelection" @click="handleReimburse(InvoiceReimburseStatus.REIMBURSED)">
          <template #icon><MoneyCollectOutlined /></template>
          批量报销
        </a-button>
        <a-button
          type="primary"
          :disabled="!hasSelection"
          @click="handleReimburse(InvoiceReimburseStatus.NOT_REIMBURSED)"
        >
          <template #icon><CloseCircleOutlined /></template>
          取消报销
        </a-button>

        <!-- 勾选发票后的合计提示 -->
        <span v-if="hasSelection" class="selected-summary">
          已选 {{ selectedRowKeys.length }} 张,价税合计:{{ selectedTotalAmount }}
        </span>
      </a-space>
    </div>

    <a-card :bordered="false" class="table-card">
      <!-- 发票性质 tab 切换(默认全部) -->
      <a-tabs v-model:active-key="natureTabKey" class="list-tabs" @change="handleSearch">
        <a-tab-pane key="all" tab="全部" />
        <a-tab-pane v-for="opt in natureOptions" :key="String(opt.value)" :tab="opt.label" />
      </a-tabs>

      <a-table
        :columns="columns"
        :data-source="records"
        :loading="loading"
        :row-selection="rowSelection"
        :pagination="{
          current: pageIndex,
          pageSize,
          total,
          showSizeChanger: true,
          showTotal: (t: number) => `共 ${t} 条`,
          onChange: handlePageChange,
        }"
        bordered
        :row-key="(record: Invoice) => record.invoice_id"
        :scroll="{ x: 'max-content' }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'item_names'">
            <!-- 产品名称过长时截断,hover 显示完整内容 -->
            <a-tooltip :title="record.item_names || ''">
              <div class="item-names-cell">{{ record.item_names || '-' }}</div>
            </a-tooltip>
          </template>

          <template v-else-if="column.key === 'seller_name'">
            <!-- 销售方名称过长时截断,hover 显示完整内容 -->
            <a-tooltip :title="record.seller_name || ''">
              <div class="seller-name-cell">{{ record.seller_name || '-' }}</div>
            </a-tooltip>
          </template>

          <template v-else-if="column.key === 'sub_type_desc'">
            {{ record.sub_type_desc || '-' }}
          </template>

          <template v-else-if="column.key === 'invoice_date'">
            {{ formatDatePart(record.invoice_date) }}
          </template>

          <template v-else-if="column.key === 'total_amount'">
            <span class="amount-text">¥{{ record.total_amount ?? '-' }}</span>
          </template>

          <template v-else-if="column.key === 'tax_amount'">
            <span class="amount-text">¥{{ record.tax_amount ?? '-' }}</span>
          </template>

          <template v-else-if="column.key === 'invoice_nature'">
            <a-tag
              v-if="record.invoice_nature != null"
              :color="record.invoice_nature === InvoiceNature.ACTUAL ? 'blue' : 'purple'"
            >
              {{ INVOICE_NATURE_LABELS[record.invoice_nature] || '-' }}
            </a-tag>
            <span v-else>-</span>
          </template>

          <template v-else-if="column.key === 'invoice_purpose'">
            <a-tag v-if="record.invoice_purpose != null" color="cyan">
              {{ INVOICE_PURPOSE_LABELS[record.invoice_purpose] || '-' }}
            </a-tag>
            <span v-else>-</span>
          </template>

          <template v-else-if="column.key === 'is_tax_filed'">
            <a-tag v-if="record.is_tax_filed === InvoiceTaxStatus.FILED" color="success">已报税</a-tag>
            <a-tag v-else>未报税</a-tag>
          </template>

          <template v-else-if="column.key === 'tax_filed_time'">
            {{ formatDateTime(record.tax_filed_time) }}
          </template>

          <template v-else-if="column.key === 'is_reimbursed'">
            <a-tag v-if="record.is_reimbursed === InvoiceReimburseStatus.REIMBURSED" color="green">已报销</a-tag>
            <a-tag v-else>未报销</a-tag>
          </template>

          <template v-else-if="column.key === 'is_corporate'">
            <a-tag v-if="record.is_corporate === InvoiceCorporate.CORPORATE" color="orange">对公转账</a-tag>
            <a-tag v-else>非对公</a-tag>
          </template>

          <template v-else-if="column.key === 'reimbursed_time'">
            {{ formatDateTime(record.reimbursed_time) }}
          </template>

          <template v-else-if="column.key === 'create_time'">
            {{ formatDateTime(record.create_time) }}
          </template>

          <template v-else-if="column.key === 'action'">
            <a-button type="link" size="small" @click="openEdit(record as Invoice)">编辑</a-button>
            <a-button type="link" size="small" @click="openDetail(record as Invoice)">详情</a-button>
            <!-- 删除:行内二次确认;已被费用单关联的发票由服务端拒绝并提示 -->
            <a-popconfirm
              title="确定要删除此发票吗？"
              ok-text="删除"
              cancel-text="取消"
              placement="left"
              @confirm="handleDelete(record as Invoice)"
            >
              <a-button type="link" size="small" danger>删除</a-button>
            </a-popconfirm>
          </template>
        </template>
      </a-table>
    </a-card>

    <!-- 单个/批量识别弹窗(进项页固定进项方向) -->
    <InvoiceUploadModal
      v-model:open="uploadOpen"
      :mode="uploadMode"
      :fixed-direction="InvoiceDirection.INPUT"
      @success="loadList"
    />

    <!-- 发票编辑弹窗 -->
    <InvoiceEditModal v-model:open="editOpen" :invoice="editInvoice" @success="loadList" />

    <!-- 发票详情抽屉 -->
    <InvoiceDetailDrawer v-model:open="detailOpen" :invoice-id="detailId" />
  </div>
</template>

<script setup lang="ts">
/**
 * 进项发票列表页:进销项方向固定为进项,功能与原发票管理完全一致
 * 分页查询 + 性质 tab 切换 + 筛选(用途/报税状态/报销状态/转账方式/开票日期区间/关键字)
 * 入口:单个识别、批量识别(弹窗),发票编辑、发票详情(抽屉),多选批量报税/取消报税、批量报销/取消报销
 * (销项发票在独立的销项发票页维护,仅识别记录,不支持报税/报销)
 */
import dayjs from 'dayjs';
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { message, Modal } from 'ant-design-vue';
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  DownloadOutlined,
  FileAddOutlined,
  FileZipOutlined,
  FolderAddOutlined,
  MoneyCollectOutlined,
} from '@ant-design/icons-vue';
import { invoiceApi } from '@/api/invoice';
import { downloadBlob, parseDispositionFilename } from '@/utils/download';
import { useAuthStore } from '@/stores/auth';
import {
  INVOICE_CORPORATE_LABELS,
  INVOICE_NATURE_LABELS,
  INVOICE_PURPOSE_LABELS,
  INVOICE_REIMBURSE_STATUS_LABELS,
  INVOICE_TAX_STATUS_LABELS,
  InvoiceCorporate,
  InvoiceDirection,
  InvoiceNature,
  InvoiceReimburseStatus,
  InvoiceTaxStatus,
} from '@/types/invoice';
import type { Invoice, InvoiceExportQuery, InvoiceListQuery } from '@/types/invoice';
import { sumInvoiceTotalAmount, validateReimburseSelection, validateTaxSelection } from '@/utils/invoice';
import InvoiceUploadModal from '@/components/invoice/InvoiceUploadModal.vue';
import InvoiceEditModal from '@/components/invoice/InvoiceEditModal.vue';
import InvoiceDetailDrawer from '@/components/invoice/InvoiceDetailDrawer.vue';

const columns = [
  { title: '发票号码', dataIndex: 'invoice_number', key: 'invoice_number', width: 200, fixed: 'left' as const },
  { title: '产品名称', dataIndex: 'item_names', key: 'item_names', width: 220 },
  { title: '销售方', dataIndex: 'seller_name', key: 'seller_name', width: 200 },
  { title: '价税合计', dataIndex: 'total_amount', key: 'total_amount', align: 'right' as const },
  { title: '报税状态', dataIndex: 'is_tax_filed', key: 'is_tax_filed' },
  { title: '报销状态', dataIndex: 'is_reimbursed', key: 'is_reimbursed' },
  { title: '转账方式', dataIndex: 'is_corporate', key: 'is_corporate' },
  { title: '性质', dataIndex: 'invoice_nature', key: 'invoice_nature' },
  { title: '用途', dataIndex: 'invoice_purpose', key: 'invoice_purpose' },
  { title: '开票日期', dataIndex: 'invoice_date', key: 'invoice_date' },
  { title: '报税时间', dataIndex: 'tax_filed_time', key: 'tax_filed_time' },
  { title: '报销时间', dataIndex: 'reimbursed_time', key: 'reimbursed_time' },
  { title: '发票类型', dataIndex: 'sub_type_desc', key: 'sub_type_desc' },
  { title: '上传人', dataIndex: 'user_name', key: 'user_name' },
  { title: '购买方', dataIndex: 'buyer_name', key: 'buyer_name', ellipsis: true },
  { title: '税额', dataIndex: 'tax_amount', key: 'tax_amount', align: 'right' as const },
  { title: '上传时间', dataIndex: 'create_time', key: 'create_time' },
  { title: '操作', key: 'action', fixed: 'right' as const },
];

// ============ 列表状态 ============
const loading = ref(false);
const records = ref<Invoice[]>([]);
const pageIndex = ref(1);
const pageSize = ref(10);
const total = ref(0);

// ============ 多选与批量报税 ============
const authStore = useAuthStore();
/** 已选中发票的 invoice_id 列表 */
const selectedRowKeys = ref<string[]>([]);

/** 是否已勾选发票,控制批量报税/取消报税按钮可用状态 */
const hasSelection = computed(() => selectedRowKeys.value.length > 0);

/** 行多选配置:勾选变化时同步 selectedRowKeys */
const rowSelection = computed(() => ({
  selectedRowKeys: selectedRowKeys.value,
  onChange: (keys: (string | number)[]) => {
    selectedRowKeys.value = keys as string[];
  },
}));

/** 已勾选的完整行数据(用于批量报税预校验与金额汇总) */
const selectedRecords = computed(() =>
  records.value.filter((record) => selectedRowKeys.value.includes(record.invoice_id)),
);

/** 已勾选发票的价税合计总额(空值不计入,两位小数) */
const selectedTotalAmount = computed(() => sumInvoiceTotalAmount(selectedRecords.value));

/** 清空选中 */
const clearSelection = () => {
  selectedRowKeys.value = [];
};

// ============ 筛选状态 ============
/** 发票性质筛选:undefined-全部,数值-对应性质 */
const filterNature = ref<number | undefined>(undefined);

/** 发票性质 tab 的 activeKey('all'-全部),与 filterNature 双向同步 */
const natureTabKey = computed<string | number>({
  get: () => (filterNature.value === undefined ? 'all' : String(filterNature.value)),
  set: (key) => {
    filterNature.value = key === 'all' ? undefined : Number(key);
  },
});
const filterPurpose = ref<number | undefined>(undefined);
/** 金额筛选(价税合计,精确匹配) */
const filterAmount = ref<number | undefined>(undefined);
/** 报税状态筛选:1-未报税,2-已报税 */
const filterTaxStatus = ref<number | undefined>(undefined);
/** 报销状态筛选:1-未报销,2-已报销 */
const filterReimburseStatus = ref<number | undefined>(undefined);
/** 转账方式筛选:1-非对公,2-对公转账 */
const filterCorporate = ref<number | undefined>(undefined);
const filterKeyword = ref('');
/** 开票日期区间,[start_date, end_date],YYYY-MM-DD */
const filterDateRange = ref<[string, string]>();
const filterTag = ref('');

// 看板下钻:URL 携带日期区间参数时初始化筛选(无参数时保持默认行为)
const route = useRoute();
const drillStartDate = route.query.start_date;
const drillEndDate = route.query.end_date;
if (
  typeof drillStartDate === 'string' &&
  typeof drillEndDate === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(drillStartDate) &&
  /^\d{4}-\d{2}-\d{2}$/.test(drillEndDate)
) {
  filterDateRange.value = [drillStartDate, drillEndDate];
}

// 发票性质 tab 选项与其余筛选下拉选项
const natureOptions = Object.entries(INVOICE_NATURE_LABELS).map(([value, label]) => ({
  label,
  value: Number(value),
}));
const purposeOptions = Object.entries(INVOICE_PURPOSE_LABELS).map(([value, label]) => ({
  label,
  value: Number(value),
}));
const taxStatusOptions = Object.entries(INVOICE_TAX_STATUS_LABELS).map(([value, label]) => ({
  label,
  value: Number(value),
}));
const reimburseStatusOptions = Object.entries(INVOICE_REIMBURSE_STATUS_LABELS).map(([value, label]) => ({
  label,
  value: Number(value),
}));
const corporateOptions = Object.entries(INVOICE_CORPORATE_LABELS).map(([value, label]) => ({
  label,
  value: Number(value),
}));

/** 组装当前筛选条件(列表查询与 Excel 导出共用,不含分页参数) */
const buildFilterQuery = (): InvoiceExportQuery => {
  const query: InvoiceExportQuery = {
    // 进项页固定只查进项发票
    invoice_direction: InvoiceDirection.INPUT,
  };
  if (filterNature.value !== undefined) {
    query.invoice_nature = filterNature.value;
  }
  if (filterPurpose.value !== undefined) {
    query.invoice_purpose = filterPurpose.value;
  }
  if (filterAmount.value !== undefined) {
    query.total_amount = filterAmount.value;
  }
  if (filterTaxStatus.value !== undefined) {
    query.is_tax_filed = filterTaxStatus.value;
  }
  if (filterReimburseStatus.value !== undefined) {
    query.is_reimbursed = filterReimburseStatus.value;
  }
  if (filterCorporate.value !== undefined) {
    query.is_corporate = filterCorporate.value;
  }
  if (filterDateRange.value?.[0]) {
    query.start_date = filterDateRange.value[0];
  }
  if (filterDateRange.value?.[1]) {
    query.end_date = filterDateRange.value[1];
  }
  if (filterTag.value) {
    query.tag = filterTag.value;
  }
  const keyword = filterKeyword.value.trim();
  if (keyword) {
    query.keyword = keyword;
  }
  return query;
};

/** 加载发票列表(服务端分页);翻页/筛选/刷新都会重新加载,选中状态随之清空避免跨页残留 */
const loadList = async () => {
  selectedRowKeys.value = [];
  loading.value = true;
  try {
    const query: InvoiceListQuery = {
      pageIndex: pageIndex.value,
      pageSize: pageSize.value,
      ...buildFilterQuery(),
    };

    const res = await invoiceApi.list(query);
    records.value = res.datas.items || [];
    total.value = res.datas.total || 0;
  } catch {
    // 错误已由全局拦截器提示
  } finally {
    loading.value = false;
  }
};

// ============ Excel 导出 ============
/** 导出进行中状态,防止重复触发 */
const exporting = ref(false);

/** 按当前筛选条件导出全部发票 Excel(含明细条目,每条明细一行,票面字段合并) */
const handleExport = async () => {
  if (exporting.value) return;
  exporting.value = true;
  try {
    const res = await invoiceApi.exportExcel(buildFilterQuery());
    // 服务端出错时返回 JSON(而非 xlsx 流),解析错误信息提示
    if (res.data.type === 'application/json') {
      const text = await res.data.text();
      message.error((JSON.parse(text) as { msg?: string }).msg || '导出失败');
      return;
    }
    const filename = parseDispositionFilename(
      res.headers['content-disposition'] as string | undefined,
      '发票列表导出.xlsx',
    );
    downloadBlob(res.data, filename);
  } catch {
    // 网络等错误已由全局拦截器提示
  } finally {
    exporting.value = false;
  }
};

// ============ 原始文件导出 ============
/** 原始文件导出进行中状态,防止重复触发 */
const filesExporting = ref(false);

/** 按当前筛选条件导出全部发票原始文件 ZIP(命名:序号_销售方名称_金额,顺序与Excel导出一致) */
const handleExportFiles = async () => {
  if (filesExporting.value) return;
  filesExporting.value = true;
  try {
    const res = await invoiceApi.exportFiles(buildFilterQuery());
    // 服务端出错时返回 JSON(而非 zip 流),解析错误信息提示
    if (res.data.type === 'application/json') {
      const text = await res.data.text();
      message.error((JSON.parse(text) as { msg?: string }).msg || '导出失败');
      return;
    }
    const filename = parseDispositionFilename(
      res.headers['content-disposition'] as string | undefined,
      '发票原始文件导出.zip',
    );
    downloadBlob(res.data, filename);
  } catch {
    // 网络等错误已由全局拦截器提示
  } finally {
    filesExporting.value = false;
  }
};

/** 查询(重置页码) */
const handleSearch = () => {
  pageIndex.value = 1;
  loadList();
};

/** 重置筛选条件并刷新 */
const handleReset = () => {
  filterNature.value = undefined;
  filterPurpose.value = undefined;
  filterAmount.value = undefined;
  filterTaxStatus.value = undefined;
  filterReimburseStatus.value = undefined;
  filterCorporate.value = undefined;
  filterKeyword.value = '';
  filterDateRange.value = undefined;
  pageIndex.value = 1;
  loadList();
};

const handlePageChange = (page: number, size: number) => {
  pageIndex.value = page;
  pageSize.value = size;
  loadList();
};

// ============ 识别弹窗 ============
const uploadOpen = ref(false);
const uploadMode = ref<'single' | 'batch'>('single');

const openUpload = (mode: 'single' | 'batch') => {
  uploadMode.value = mode;
  uploadOpen.value = true;
};

// ============ 编辑弹窗 ============
const editOpen = ref(false);
/** 待编辑的发票行数据(打开弹窗时回填表单) */
const editInvoice = ref<Invoice | null>(null);

const openEdit = (record: Invoice) => {
  editInvoice.value = record;
  editOpen.value = true;
};

// ============ 详情抽屉 ============
const detailOpen = ref(false);
const detailId = ref('');

const openDetail = (record: Invoice) => {
  detailId.value = record.invoice_id;
  detailOpen.value = true;
};

/**
 * 删除发票:popconfirm 二次确认 → 调接口 → 成功后刷新列表
 * 若当前页删至最后一条且不在第一页,自动回退一页,避免看到空页
 */
const handleDelete = async (record: Invoice) => {
  try {
    await invoiceApi.delete(record.invoice_id);
    message.success('删除成功');
    if (records.value.length === 1 && pageIndex.value > 1) {
      pageIndex.value -= 1;
    }
    loadList();
  } catch {
    // 错误已由全局拦截器提示(如发票已被费用单关联)
  }
};

/**
 * 批量报税/取消报税:前端预校验 → 二次确认 → 调接口 → 刷新列表
 * 服务端为整批校验(任一不符合条件整批拒绝),预校验可拦截无效请求
 * @param targetStatus 目标报税状态:1-取消报税,2-报税
 */
const handleTaxFile = (targetStatus: number) => {
  // 操作人自动取当前登录用户
  const userId = authStore.user?.user_id;
  if (!userId) {
    message.error('用户信息缺失,请重新登录后再试');
    return;
  }
  // 已勾选行数据用于前端预校验(与服务端整批校验规则一致)
  const recordsToTax = selectedRecords.value;
  const check = validateTaxSelection(recordsToTax, targetStatus);
  if (!check.valid) {
    message.warning(check.msg);
    return;
  }
  const isFiling = targetStatus === InvoiceTaxStatus.FILED;
  Modal.confirm({
    title: isFiling ? '确认批量报税？' : '确认取消报税？',
    content: isFiling
      ? `将对选中的 ${recordsToTax.length} 张发票标记为已报税,价税合计 ${sumInvoiceTotalAmount(recordsToTax)} 元,并记录报税时间与操作人。`
      : `将对选中的 ${recordsToTax.length} 张发票恢复为未报税,价税合计 ${sumInvoiceTotalAmount(recordsToTax)} 元,并清空其报税时间与操作人。`,
    okText: isFiling ? '报税' : '取消报税',
    cancelText: '取消',
    onOk: async () => {
      try {
        const res = await invoiceApi.taxFile({
          invoice_ids: recordsToTax.map((record) => record.invoice_id),
          is_tax_filed: targetStatus,
          user_id: userId,
        });
        message.success(`${isFiling ? '报税' : '取消报税'}成功,共更新 ${res.datas.updated_count} 张发票`);
        clearSelection();
        loadList();
      } catch {
        // 失败已由全局拦截器提示(如整批不符合条件),关闭确认框由用户重新选择
      }
    },
  });
};

/**
 * 批量报销/取消报销:前端预校验 → 二次确认 → 调接口 → 刷新列表
 * 服务端为整批校验(任一不符合条件整批拒绝),预校验可拦截无效请求
 * @param targetStatus 目标报销状态:1-取消报销,2-报销
 */
const handleReimburse = (targetStatus: number) => {
  // 操作人自动取当前登录用户
  const userId = authStore.user?.user_id;
  if (!userId) {
    message.error('用户信息缺失,请重新登录后再试');
    return;
  }
  // 已勾选行数据用于前端预校验(与服务端整批校验规则一致)
  const recordsToReimburse = selectedRecords.value;
  const check = validateReimburseSelection(recordsToReimburse, targetStatus);
  if (!check.valid) {
    message.warning(check.msg);
    return;
  }
  const isReimbursing = targetStatus === InvoiceReimburseStatus.REIMBURSED;
  Modal.confirm({
    title: isReimbursing ? '确认批量报销？' : '确认取消报销？',
    content: isReimbursing
      ? `将对选中的 ${recordsToReimburse.length} 张发票标记为已报销,价税合计 ${sumInvoiceTotalAmount(recordsToReimburse)} 元,并记录报销时间与操作人。`
      : `将对选中的 ${recordsToReimburse.length} 张发票恢复为未报销,价税合计 ${sumInvoiceTotalAmount(recordsToReimburse)} 元,并清空其报销时间与操作人。`,
    okText: isReimbursing ? '报销' : '取消报销',
    cancelText: '取消',
    onOk: async () => {
      try {
        const res = await invoiceApi.reimburse({
          invoice_ids: recordsToReimburse.map((record) => record.invoice_id),
          is_reimbursed: targetStatus,
          user_id: userId,
        });
        message.success(`${isReimbursing ? '报销' : '取消报销'}成功,共更新 ${res.datas.updated_count} 张发票`);
        clearSelection();
        loadList();
      } catch {
        // 失败已由全局拦截器提示(如整批不符合条件),关闭确认框由用户重新选择
      }
    },
  });
};

/** 开票日期仅展示日期部分 */
const formatDatePart = (date: string | null): string => {
  if (!date) return '-';
  return date.slice(0, 10);
};

/** 时间格式化为本地日期时间 */
const formatDateTime = (date: string | null): string => {
  if (!date) return '-';
  return dayjs(date).format('YYYY/MM/DD HH:mm');
};

onMounted(() => {
  loadList();
});
</script>

<style scoped lang="scss">
.page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

/* 头部两行布局:第一行筛选条件,第二行操作按钮 */
.page-head {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
}

/* 性质 tab:去掉默认下边距,由 .page 的 gap 控制间距 */
.list-tabs :deep(.ant-tabs-nav) {
  margin-bottom: 0;
}

/* 已选发票合计提示:金额加粗等宽 */
.selected-summary {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.amount-text {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

/* 产品名称单元格:固定最大宽度,超出单行省略,hover 由 a-tooltip 展示全文 */
.item-names-cell {
  max-width: 200px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

/* 销售方单元格:固定最大宽度,超出单行省略,hover 由 a-tooltip 展示全文 */
.seller-name-cell {
  max-width: 200px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.action-buttons {
  margin-top: 12px;
}

.table-card {
  border-radius: 12px;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
}

.table-card :deep(.ant-card-body) {
  padding: 0;
}

.table-card :deep(.ant-table-tbody > tr:hover > td) {
  background: #dce8f5;
}
</style>
