<template>
  <div class="page">
    <div class="page-head">
      <!-- 筛选条件与查询/重置 -->
      <a-space :size="12" wrap>
        <a-input
          v-model:value="filterKeyword"
          placeholder="报价单编号/客户名称"
          style="width: 220px"
          allow-clear
          @press-enter="handleSearch"
        />

        <a-button type="primary" @click="handleSearch">查询</a-button>
        <a-button @click="handleReset">重置</a-button>
        <!-- 新建报价单入口 -->
        <a-button type="primary" @click="openForm(null)">
          <template #icon><PlusOutlined /></template>
          新建报价单
        </a-button>
      </a-space>
    </div>

    <a-card :bordered="false" class="table-card">
      <!-- 业务状态 tab 切换(默认全部) -->
      <a-tabs v-model:active-key="bizStatusTabKey" class="list-tabs" @change="handleSearch">
        <a-tab-pane key="all" tab="全部" />
        <a-tab-pane v-for="opt in bizStatusOptions" :key="String(opt.value)" :tab="opt.label" />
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
        :row-key="(record: QuoteListItem) => record.quote_id"
        :scroll="{ x: 'max-content' }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'valid_days'">{{ record.valid_days }} 天</template>

          <template v-else-if="column.key === 'total_amount'">
            <span class="amount-text">¥{{ record.total_amount }}</span>
          </template>

          <template v-else-if="column.key === 'biz_status'">
            <a-tag :color="QUOTE_BIZ_STATUS_COLORS[record.biz_status] || 'default'">
              {{ QUOTE_BIZ_STATUS_LABELS[record.biz_status] || '-' }}
            </a-tag>
          </template>

          <template v-else-if="column.key === 'action'">
            <!-- 操作按钮两行网格布局,按列对齐 -->
            <div class="action-grid">
              <a-button type="link" size="small" @click="openDetail(record as QuoteListItem)">详情</a-button>
              <!-- PDF 预览:服务端按模板实时渲染 -->
              <a-button
                type="link"
                size="small"
                :loading="pdfLoadingId === record.quote_id"
                @click="handlePreviewPdf(record as QuoteListItem)"
              >
                生成PDF
              </a-button>
              <!-- 编辑:成交后仅允许改说明类字段,入口保留 -->
              <a-button type="link" size="small" @click="openForm(record as QuoteListItem)">编辑</a-button>
              <!-- 成交:弹确认框展示摘要并可改订单名称,确认后自动生成销售订单 -->
              <a-button
                v-if="record.biz_status !== QuoteBizStatus.SUCCESS"
                type="link"
                size="small"
                @click="openSuccess(record as QuoteListItem)"
              >
                生成销售单
              </a-button>
              <!-- 状态改回:未成交可恢复已报价,已报价/成交可标记未成交 -->
              <a-button
                v-if="record.biz_status === QuoteBizStatus.FAILED"
                type="link"
                size="small"
                @click="handleRevertQuoted(record as QuoteListItem)"
              >
                恢复已报价
              </a-button>
              <a-button
                v-if="record.biz_status !== QuoteBizStatus.FAILED"
                type="link"
                size="small"
                @click="handleMarkFailed(record as QuoteListItem)"
              >
                未成交
              </a-button>
              <a-popconfirm
                title="确定要删除此报价单吗？"
                ok-text="删除"
                cancel-text="取消"
                placement="left"
                @confirm="handleDelete(record as QuoteListItem)"
              >
                <a-button type="link" size="small" danger>删除</a-button>
              </a-popconfirm>
            </div>
          </template>
        </template>
      </a-table>
    </a-card>

    <!-- 新建/编辑报价单弹窗 -->
    <QuoteFormModal v-model:open="formOpen" :quote="formTarget" @success="loadList" />

    <!-- 报价单详情抽屉 -->
    <QuoteDetailDrawer v-model:open="detailOpen" :quote-id="detailId" />

    <!-- 成交确认弹窗 -->
    <QuoteSuccessModal v-model:open="successOpen" :quote="successTarget" @success="loadList" />
  </div>
</template>

<script setup lang="ts">
/**
 * 报价单列表页:分页查询 + 业务状态 tab 切换 + 关键字筛选(编号/客户名称)
 * 入口:新建/编辑(弹窗)、详情(抽屉,含 PDF 预览/下载)、PDF 快捷预览、成交确认、状态改回、删除
 * 业务规则:成交自动生成销售订单(一单一张);成交后锁定明细/客户/报价日期;
 * 状态可在 已报价/成交/未成交 间改回,已生成订单保留
 */
import { computed, onMounted, ref } from 'vue';
import { message } from 'ant-design-vue';
import { PlusOutlined } from '@ant-design/icons-vue';
import { quoteApi } from '@/api/quote';
import { useAuthStore } from '@/stores/auth';
import { QUOTE_BIZ_STATUS_COLORS, QUOTE_BIZ_STATUS_LABELS, QuoteBizStatus } from '@/types/quotation';
import type { QuoteListItem, QuoteListQuery } from '@/types/quotation';
import QuoteFormModal from '@/components/quote/QuoteFormModal.vue';
import QuoteDetailDrawer from '@/components/quote/QuoteDetailDrawer.vue';
import QuoteSuccessModal from '@/components/quote/QuoteSuccessModal.vue';

const columns = [
  { title: '报价单编号', dataIndex: 'quote_no', key: 'quote_no', width: 140, fixed: 'left' as const },
  { title: '客户名称', dataIndex: 'customer_name', key: 'customer_name', width: 180, ellipsis: true },
  { title: '联系人', dataIndex: 'contact_name', key: 'contact_name', width: 100 },
  { title: '联系方式', dataIndex: 'contact_phone', key: 'contact_phone', width: 130 },
  { title: '报价日期', dataIndex: 'quote_date', key: 'quote_date', width: 110 },
  { title: '有效期', key: 'valid_days', width: 80 },
  { title: '总金额', key: 'total_amount', width: 120, align: 'right' as const },
  { title: '状态', key: 'biz_status', width: 90 },
  { title: '创建时间', dataIndex: 'create_time', key: 'create_time', width: 170 },
  { title: '操作', key: 'action', width: 240, fixed: 'right' as const },
];

const authStore = useAuthStore();

// ============ 列表状态 ============
const loading = ref(false);
const records = ref<QuoteListItem[]>([]);
const pageIndex = ref(1);
const pageSize = ref(10);
const total = ref(0);

// ============ 筛选状态 ============
/** 业务状态筛选:undefined-全部,数值-对应状态 */
const filterBizStatus = ref<number | undefined>(undefined);

/** 业务状态 tab 的 activeKey('all'-全部),与 filterBizStatus 双向同步 */
const bizStatusTabKey = computed<string | number>({
  get: () => (filterBizStatus.value === undefined ? 'all' : String(filterBizStatus.value)),
  set: (key) => {
    filterBizStatus.value = key === 'all' ? undefined : Number(key);
  },
});
const filterKeyword = ref('');

const bizStatusOptions = Object.entries(QUOTE_BIZ_STATUS_LABELS).map(([value, label]) => ({
  label,
  value: Number(value),
}));

/** 加载报价单列表(服务端分页);翻页/筛选/刷新共用 */
const loadList = async () => {
  loading.value = true;
  try {
    const query: QuoteListQuery = {
      pageIndex: pageIndex.value,
      pageSize: pageSize.value,
    };
    if (filterBizStatus.value) {
      query.biz_status = filterBizStatus.value;
    }
    const keyword = filterKeyword.value.trim();
    if (keyword) {
      query.keyword = keyword;
    }

    const res = await quoteApi.list(query);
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
  filterBizStatus.value = undefined;
  filterKeyword.value = '';
  pageIndex.value = 1;
  loadList();
};

const handlePageChange = (page: number, size: number) => {
  pageIndex.value = page;
  pageSize.value = size;
  loadList();
};

// ============ 新建/编辑弹窗 ============
const formOpen = ref(false);
/** 编辑目标报价单,null 表示新建 */
const formTarget = ref<QuoteListItem | null>(null);

const openForm = (record: QuoteListItem | null) => {
  formTarget.value = record;
  formOpen.value = true;
};

// ============ 详情抽屉 ============
const detailOpen = ref(false);
const detailId = ref('');

const openDetail = (record: QuoteListItem) => {
  detailId.value = record.quote_id;
  detailOpen.value = true;
};

// ============ 成交确认弹窗 ============
const successOpen = ref(false);
const successTarget = ref<QuoteListItem | null>(null);

const openSuccess = (record: QuoteListItem) => {
  successTarget.value = record;
  successOpen.value = true;
};

// ============ PDF 快捷预览 ============
/** 正在生成 PDF 的报价单 ID(按钮 loading) */
const pdfLoadingId = ref('');

/** PDF 预览:服务端实时渲染后新窗口打开 */
const handlePreviewPdf = async (record: QuoteListItem) => {
  pdfLoadingId.value = record.quote_id;
  try {
    const res = await quoteApi.pdf(record.quote_id);
    if (res.datas?.url) {
      window.open(res.datas.url, '_blank');
    }
  } catch {
    // 错误已由全局拦截器提示
  } finally {
    pdfLoadingId.value = '';
  }
};

// ============ 状态流转 ============
/** 标记未成交(已报价/成交 → 未成交;已生成订单保留) */
const handleMarkFailed = async (record: QuoteListItem) => {
  const userId = authStore.user?.user_id;
  if (!userId) {
    message.error('用户信息缺失,请重新登录后再试');
    return;
  }
  try {
    await quoteApi.updateStatus({ user_id: userId, quote_id: record.quote_id, biz_status: QuoteBizStatus.FAILED });
    message.success('已标记为未成交');
    loadList();
  } catch {
    // 错误已由全局拦截器提示
  }
};

/** 恢复已报价(未成交 → 已报价) */
const handleRevertQuoted = async (record: QuoteListItem) => {
  const userId = authStore.user?.user_id;
  if (!userId) {
    message.error('用户信息缺失,请重新登录后再试');
    return;
  }
  try {
    await quoteApi.updateStatus({ user_id: userId, quote_id: record.quote_id, biz_status: QuoteBizStatus.QUOTED });
    message.success('已恢复为已报价');
    loadList();
  } catch {
    // 错误已由全局拦截器提示
  }
};

/**
 * 删除报价单:popconfirm 二次确认 → 软删除 → 成功后刷新列表
 * 已成交报价单删除后其生成的销售订单保留;当前页删空时自动回退一页
 */
const handleDelete = async (record: QuoteListItem) => {
  try {
    await quoteApi.delete(record.quote_id);
    message.success('删除成功');
    if (records.value.length === 1 && pageIndex.value > 1) {
      pageIndex.value -= 1;
    }
    loadList();
  } catch {
    // 错误已由全局拦截器提示
  }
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

/* 头部布局:筛选条件与操作按钮 */
.page-head {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
}

/* 业务状态 tab:去掉默认下边距,由 .page 的 gap 控制间距 */
.list-tabs :deep(.ant-tabs-nav) {
  margin-bottom: 0;
}

.amount-text {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

/* 操作列:按钮两行网格布局,三列等宽对齐 */
.action-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  justify-items: center;
  row-gap: 2px;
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
