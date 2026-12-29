<template>
  <div class="page">
    <div class="page-head">
      <!-- 第一行:搜索条件与查询/重置 -->
      <a-space :size="12" wrap>
        <a-input-number
          v-model:value="filterAmount"
          placeholder="价税合计"
          :min="0"
          :precision="2"
          style="width: 140px"
          @press-enter="handleSearch"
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

      <!-- 第二行:单个/批量识别(销项发票仅识别记录,无报税/报销等批量操作) -->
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
      </a-space>
    </div>

    <a-card :bordered="false" class="table-card">
      <a-table
        :columns="columns"
        :data-source="records"
        :loading="loading"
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

          <template v-else-if="column.key === 'sub_type_desc'">
            {{ record.sub_type_desc || '-' }}
          </template>

          <template v-else-if="column.key === 'invoice_date'">
            {{ formatDatePart(record.invoice_date) }}
          </template>

          <template v-else-if="column.key === 'total_amount'">
            <span class="amount-text">¥{{ record.total_amount ?? '-' }}</span>
          </template>

          <template v-else-if="column.key === 'create_time'">
            {{ formatDateTime(record.create_time) }}
          </template>

          <template v-else-if="column.key === 'action'">
            <a-button type="link" size="small" @click="openEdit(record as Invoice)">编辑</a-button>
            <a-button type="link" size="small" @click="openDetail(record as Invoice)">详情</a-button>
            <!-- 删除:行内二次确认;已被销售订单关联的发票由服务端拒绝并提示 -->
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

    <!-- 单个/批量识别弹窗(销项页固定销项方向,无需性质/用途) -->
    <InvoiceUploadModal
      v-model:open="uploadOpen"
      :mode="uploadMode"
      :fixed-direction="InvoiceDirection.OUTPUT"
      @success="loadList"
    />

    <!-- 发票编辑弹窗(销项仅标签可编辑) -->
    <InvoiceEditModal v-model:open="editOpen" :invoice="editInvoice" @success="loadList" />

    <!-- 发票详情抽屉 -->
    <InvoiceDetailDrawer v-model:open="detailOpen" :invoice-id="detailId" />
  </div>
</template>

<script setup lang="ts">
/**
 * 销项发票列表页:进销项方向固定为销项,仅识别记录留档
 * - 无发票性质、发票用途,不支持报税与报销(报税/报销仅进项发票适用)
 * - 筛选:开票日期区间/关键字/标签;操作:编辑(仅标签)、详情、删除
 * - 可供销售订单关联销项发票(在销售订单页选择)
 */
import dayjs from 'dayjs';
import { onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { message } from 'ant-design-vue';
import { DownloadOutlined, FileAddOutlined, FileZipOutlined, FolderAddOutlined } from '@ant-design/icons-vue';
import { invoiceApi } from '@/api/invoice';
import { downloadBlob, parseDispositionFilename } from '@/utils/download';
import { InvoiceDirection } from '@/types/invoice';
import type { Invoice, InvoiceExportQuery, InvoiceListQuery } from '@/types/invoice';
import InvoiceUploadModal from '@/components/invoice/InvoiceUploadModal.vue';
import InvoiceEditModal from '@/components/invoice/InvoiceEditModal.vue';
import InvoiceDetailDrawer from '@/components/invoice/InvoiceDetailDrawer.vue';

const columns = [
  { title: '发票号码', dataIndex: 'invoice_number', key: 'invoice_number', width: 200, fixed: 'left' as const },
  { title: '产品名称', dataIndex: 'item_names', key: 'item_names', width: 220 },
  { title: '销售方', dataIndex: 'seller_name', key: 'seller_name', ellipsis: true },
  { title: '价税合计', dataIndex: 'total_amount', key: 'total_amount', align: 'right' as const },
  { title: '发票类型', dataIndex: 'sub_type_desc', key: 'sub_type_desc' },
  { title: '开票日期', dataIndex: 'invoice_date', key: 'invoice_date' },
  { title: '购买方', dataIndex: 'buyer_name', key: 'buyer_name', ellipsis: true },
  { title: '上传人', dataIndex: 'user_name', key: 'user_name' },
  { title: '入库时间', dataIndex: 'create_time', key: 'create_time' },
  { title: '操作', key: 'action', width: 170, fixed: 'right' as const },
];

// ============ 列表状态 ============
const loading = ref(false);
const records = ref<Invoice[]>([]);
const pageIndex = ref(1);
const pageSize = ref(10);
const total = ref(0);

// ============ 筛选状态 ============
const filterKeyword = ref('');
/** 金额筛选(价税合计,精确匹配) */
const filterAmount = ref<number | undefined>(undefined);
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

/** 组装当前筛选条件(列表查询与 Excel 导出共用,不含分页参数) */
const buildFilterQuery = (): InvoiceExportQuery => {
  const query: InvoiceExportQuery = {
    // 销项页固定只查销项发票
    invoice_direction: InvoiceDirection.OUTPUT,
  };
  if (filterAmount.value !== undefined) {
    query.total_amount = filterAmount.value;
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

/** 加载销项发票列表(服务端分页);翻页/筛选/刷新共用 */
const loadList = async () => {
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

/** 按当前筛选条件导出全部销项发票 Excel(含明细条目,每条明细一行,票面字段合并) */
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

/** 按当前筛选条件导出全部销项发票原始文件 ZIP(命名:序号_销售方名称_金额,顺序与Excel导出一致) */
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
  filterKeyword.value = '';
  filterAmount.value = undefined;
  filterDateRange.value = undefined;
  filterTag.value = '';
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

// ============ 编辑弹窗(销项仅标签可编辑) ============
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
    // 错误已由全局拦截器提示(如发票已被销售订单关联)
  }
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
