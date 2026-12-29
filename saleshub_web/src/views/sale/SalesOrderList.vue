<template>
  <div class="page">
    <div class="page-head">
      <!-- 筛选条件与查询/重置 -->
      <a-space :size="12" wrap>
        <a-select
          v-model:value="filterPayStatus"
          placeholder="收款状态"
          allow-clear
          style="width: 120px"
          :options="payStatusOptions"
          @change="handleSearch"
        />

        <a-range-picker v-model:value="filterDateRange" format="YYYY-MM-DD" value-format="YYYY-MM-DD" />

        <!-- 看板下钻带入的创建时间区间(独立于预交货日期筛选) -->
        <a-tag
          v-if="createTimeRange"
          closable
          color="blue"
          class="create-time-tag"
          @close="clearCreateTimeRange"
        >
          创建时间:{{ createTimeRange[0] }} ~ {{ createTimeRange[1] }}
        </a-tag>

        <a-input
          v-model:value="filterKeyword"
          placeholder="订单编号/客户名称"
          style="width: 220px"
          allow-clear
          @search="handleSearch"
        />

        <a-button type="primary" @click="handleSearch">查询</a-button>
        <a-button @click="handleReset">重置</a-button>
        <!-- 新建订单入口 -->
        <a-button type="primary" @click="openForm(null)">
          <template #icon><PlusOutlined /></template>
          新建订单
        </a-button>
      </a-space>
    </div>

    <a-card :bordered="false" class="table-card">
      <!-- 订单状态 tab 切换(默认全部) -->
      <a-tabs v-model:active-key="orderStatusTabKey" class="list-tabs" @change="handleSearch">
        <a-tab-pane key="all" tab="全部" />
        <a-tab-pane v-for="opt in orderStatusOptions" :key="String(opt.value)" :tab="opt.label" />
      </a-tabs>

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
        :row-key="(record: SalesOrder) => record.order_id"
        :scroll="{ x: 'max-content' }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'customer_name'">
            {{ record.customer_name }}
          </template>

          <template v-else-if="column.key === 'amount'">
            <span class="amount-text">¥{{ record.amount }}</span>
          </template>

          <template v-else-if="column.key === 'received_amount'">
            <span class="amount-text">¥{{ record.received_amount }}</span>
          </template>

          <template v-else-if="column.key === 'pay_status'">
            <a-tag :color="PAY_STATUS_COLORS[record.pay_status] || 'default'">
              {{ PAY_STATUS_LABELS[record.pay_status] || '-' }}
            </a-tag>
          </template>

          <template v-else-if="column.key === 'order_status'">
            <a-tag :color="ORDER_STATUS_COLORS[record.order_status] || 'default'">
              {{ ORDER_STATUS_LABELS[record.order_status] || '-' }}
            </a-tag>
          </template>

          <template v-else-if="column.key === 'production_progress'">
            <a-tag v-if="record.production_total === 0" color="default">未生产</a-tag>
            <a-tag v-else-if="record.production_shipped === record.production_total" color="success">
              已出库 {{ record.production_shipped }}/{{ record.production_total }}
            </a-tag>
            <a-tag v-else color="blue"> 进行中 {{ record.production_shipped }}/{{ record.production_total }} </a-tag>
          </template>

          <template v-else-if="column.key === 'delivery_date'">
            {{ formatDatePart(record.delivery_date) }}
          </template>

          <template v-else-if="column.key === 'invoice_number'">
            {{ record.invoice_number || '-' }}
          </template>

          <template v-else-if="column.key === 'create_time'">
            {{ record.create_time }}
          </template>

          <template v-else-if="column.key === 'action'">
            <!-- 单行排列:详情/编辑(未完成)/取消(未完成)/删除(已取消) -->
            <a-space :size="4">
              <a-button type="link" size="small" @click="openDetail(record as SalesOrder)">详情</a-button>
              <!-- 编辑:仅未完成订单(发货/完成后金额与合同已定型) -->
              <a-button
                v-if="record.order_status === OrderStatus.PENDING"
                type="link"
                size="small"
                @click="openForm(record as SalesOrder)"
              >
                编辑
              </a-button>
              <!-- 取消:仅未完成订单;名下生产订单须已全部取消(后端兜底校验) -->
              <a-popconfirm
                v-if="record.order_status === OrderStatus.PENDING"
                title="确认取消该销售订单？"
                @confirm="handleCancel(record as SalesOrder)"
              >
                <a-button type="link" size="small" danger>取消</a-button>
              </a-popconfirm>
              <!-- 删除:仅已取消订单(终态单据清理) -->
              <a-popconfirm
                v-if="record.order_status === OrderStatus.CANCELLED"
                title="确定要删除此订单吗？"
                ok-text="删除"
                cancel-text="取消"
                placement="left"
                @confirm="handleDelete(record as SalesOrder)"
              >
                <a-button type="link" size="small" danger>删除</a-button>
              </a-popconfirm>
            </a-space>
          </template>
        </template>
      </a-table>
    </a-card>

    <!-- 新建/修改订单弹窗 -->
    <SalesOrderFormModal v-model:open="formOpen" :order="formTarget" @success="loadList" />

    <!-- 订单详情抽屉(关联发票/发货/收款/变更状态在抽屉操作行内,操作成功刷新列表) -->
    <SalesOrderDetailDrawer v-model:open="detailOpen" :order-id="detailId" @success="loadList" />
  </div>
</template>

<script setup lang="ts">
/**
 * 销售订单列表页:分页查询 + 订单状态 tab 切换 + 筛选(收款状态/预交货日期区间/关键字)
 * 操作列仅保留 详情/编辑/删除;关联发票/发货/收款/变更状态收纳至详情抽屉操作行
 * 业务规则:已取消订单为终态(不可收款/变更状态/关联发票);已收款订单隐藏收款入口
 */
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { message } from 'ant-design-vue';
import { PlusOutlined } from '@ant-design/icons-vue';
import { salesOrderApi } from '@/api/salesOrder';
import { ORDER_STATUS_LABELS, PAY_STATUS_LABELS, OrderStatus } from '@/types/salesOrder';
import type { SalesOrder, SalesOrderListQuery } from '@/types/salesOrder';
import SalesOrderFormModal from '@/components/order/SalesOrderFormModal.vue';
import SalesOrderDetailDrawer from '@/components/order/SalesOrderDetailDrawer.vue';

/** 订单状态标签颜色 */
const ORDER_STATUS_COLORS: Record<number, string> = {
  1: 'blue',
  2: 'cyan',
  3: 'success',
  4: 'error',
};

/** 收款状态标签颜色 */
const PAY_STATUS_COLORS: Record<number, string> = {
  1: 'error',
  2: 'warning',
  3: 'success',
};

const columns = [
  { title: '订单编号', dataIndex: 'order_no', key: 'order_no', width: 110, fixed: 'left' as const },
  { title: '订单名称', dataIndex: 'order_title', key: 'order_title', width: 150, ellipsis: true },
  { title: '客户名称', dataIndex: 'customer_name', key: 'customer_name', width: 160, ellipsis: true },
  { title: '联系人', dataIndex: 'contact_name', key: 'contact_name', width: 100, ellipsis: true },
  { title: '联系方式', dataIndex: 'contact_phone', key: 'contact_phone', width: 130 },
  { title: '订单金额', dataIndex: 'amount', key: 'amount', width: 120, align: 'right' as const },
  { title: '已收金额', dataIndex: 'received_amount', key: 'received_amount', width: 120, align: 'right' as const },
  { title: '收款状态', key: 'pay_status', width: 110 },
  { title: '订单状态', key: 'order_status', width: 100 },
  { title: '生产进度', key: 'production_progress', width: 130 },
  { title: '预交货日期', key: 'delivery_date', width: 110 },
  { title: '关联发票', dataIndex: 'invoice_number', key: 'invoice_number', width: 180, ellipsis: true },
  { title: '创建时间', dataIndex: 'create_time', key: 'create_time', width: 170 },
  { title: '操作', key: 'action', width: 200, fixed: 'right' as const },
];

// ============ 列表状态 ============
const loading = ref(false);
const records = ref<SalesOrder[]>([]);
const pageIndex = ref(1);
const pageSize = ref(10);
const total = ref(0);

// ============ 筛选状态 ============
/** 订单状态筛选:undefined-全部,数值-对应状态 */
const filterOrderStatus = ref<number | undefined>(undefined);

/** 订单状态 tab 的 activeKey('all'-全部),与 filterOrderStatus 双向同步 */
const orderStatusTabKey = computed<string | number>({
  get: () => (filterOrderStatus.value === undefined ? 'all' : String(filterOrderStatus.value)),
  set: (key) => {
    filterOrderStatus.value = key === 'all' ? undefined : Number(key);
  },
});
const filterPayStatus = ref<number | undefined>(undefined);
const filterKeyword = ref('');
/** 预交货日期区间,[start_date, end_date],YYYY-MM-DD */
const filterDateRange = ref<[string, string]>();

// 看板下钻:URL 携带创建时间区间参数时初始化(订单看板按创建时间口径,与预交货日期筛选独立;无参数保持默认行为)
const route = useRoute();
const createTimeRange = ref<[string, string]>();
const drillStartDate = route.query.create_start_date;
const drillEndDate = route.query.create_end_date;
if (
  typeof drillStartDate === 'string' &&
  typeof drillEndDate === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(drillStartDate) &&
  /^\d{4}-\d{2}-\d{2}$/.test(drillEndDate)
) {
  createTimeRange.value = [drillStartDate, drillEndDate];
}

/** 清除看板下钻带入的创建时间区间并刷新 */
const clearCreateTimeRange = () => {
  createTimeRange.value = undefined;
  handleSearch();
};

// 订单状态 tab 选项与其余筛选下拉选项
const orderStatusOptions = Object.entries(ORDER_STATUS_LABELS).map(([value, label]) => ({
  label,
  value: Number(value),
}));
const payStatusOptions = Object.entries(PAY_STATUS_LABELS).map(([value, label]) => ({
  label,
  value: Number(value),
}));

/** 加载订单列表(服务端分页);翻页/筛选/刷新共用 */
const loadList = async () => {
  loading.value = true;
  try {
    const query: SalesOrderListQuery = {
      pageIndex: pageIndex.value,
      pageSize: pageSize.value,
    };
    if (filterOrderStatus.value) {
      query.order_status = filterOrderStatus.value;
    }
    if (filterPayStatus.value) {
      query.pay_status = filterPayStatus.value;
    }
    if (filterDateRange.value?.[0]) {
      query.start_date = filterDateRange.value[0];
    }
    if (filterDateRange.value?.[1]) {
      query.end_date = filterDateRange.value[1];
    }
    if (createTimeRange.value?.[0]) {
      query.create_start_date = createTimeRange.value[0];
    }
    if (createTimeRange.value?.[1]) {
      query.create_end_date = createTimeRange.value[1];
    }
    const keyword = filterKeyword.value.trim();
    if (keyword) {
      query.keyword = keyword;
    }

    const res = await salesOrderApi.list(query);
    records.value = res.datas.items || [];
    total.value = res.datas.total || 0;
  } catch {
    // 错误已由全局拦截器提示
  } finally {
    loading.value = false;
  }
};

/** 查询(重置页码) */
const handleSearch = () => {
  pageIndex.value = 1;
  loadList();
};

/** 重置筛选条件并刷新 */
const handleReset = () => {
  filterOrderStatus.value = undefined;
  filterPayStatus.value = undefined;
  filterKeyword.value = '';
  filterDateRange.value = undefined;
  createTimeRange.value = undefined;
  pageIndex.value = 1;
  loadList();
};

const handlePageChange = (page: number, size: number) => {
  pageIndex.value = page;
  pageSize.value = size;
  loadList();
};

// ============ 新建/修改弹窗 ============
const formOpen = ref(false);
/** 编辑目标订单,null 表示新建 */
const formTarget = ref<SalesOrder | null>(null);

const openForm = (record: SalesOrder | null) => {
  formTarget.value = record;
  formOpen.value = true;
};

// ============ 详情抽屉 ============
const detailOpen = ref(false);
const detailId = ref('');

const openDetail = (record: SalesOrder) => {
  detailId.value = record.order_id;
  detailOpen.value = true;
};

/** 取消订单:仅未完成订单可取消(名下生产订单须已全部取消,后端兜底校验) */
const handleCancel = async (record: SalesOrder) => {
  try {
    const res = await salesOrderApi.cancel(record.order_id);
    if (res.result === 0) {
      message.success('已取消');
      loadList();
    }
  } catch {
    // 错误已由全局拦截器提示
  }
};

/**
 * 删除订单:仅已取消订单可删除;popconfirm 二次确认 → 软删除 → 成功后刷新列表
 * 若当前页删至最后一条且不在第一页,自动回退一页,避免看到空页
 */
const handleDelete = async (record: SalesOrder) => {
  try {
    await salesOrderApi.delete(record.order_id);
    message.success('删除成功');
    if (records.value.length === 1 && pageIndex.value > 1) {
      pageIndex.value -= 1;
    }
    loadList();
  } catch {
    // 错误已由全局拦截器提示
  }
};

/** 预交货日期仅展示日期部分 */
const formatDatePart = (date: string): string => {
  return date ? date.slice(0, 10) : '-';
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

/* 订单状态 tab:去掉默认下边距,由 .page 的 gap 控制间距 */
.list-tabs :deep(.ant-tabs-nav) {
  margin-bottom: 0;
}

.amount-text {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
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
