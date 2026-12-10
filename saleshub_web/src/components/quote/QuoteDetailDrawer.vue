<template>
  <a-drawer :open="open" title="报价单详情" width="880px" :mask-closable="!loading" @close="emit('update:open', false)">
    <a-spin :spinning="loading">
      <template v-if="detail">
        <a-descriptions :column="2" bordered size="small">
          <a-descriptions-item label="报价单编号">{{ detail.quote_no }}</a-descriptions-item>
          <a-descriptions-item label="业务状态">
            <a-tag :color="QUOTE_BIZ_STATUS_COLORS[detail.biz_status] || 'default'">
              {{ QUOTE_BIZ_STATUS_LABELS[detail.biz_status] || '-' }}
            </a-tag>
          </a-descriptions-item>

          <a-descriptions-item label="客户名称">{{ detail.customer_name }}</a-descriptions-item>
          <a-descriptions-item label="客户地址">{{ detail.customer_address || '-' }}</a-descriptions-item>

          <a-descriptions-item label="联系人">{{ detail.contact_name }}</a-descriptions-item>
          <a-descriptions-item label="联系方式">{{ detail.contact_phone }}</a-descriptions-item>

          <a-descriptions-item label="报价日期">{{ detail.quote_date }}</a-descriptions-item>
          <a-descriptions-item label="报价有效期">{{ detail.valid_days }} 天</a-descriptions-item>

          <a-descriptions-item label="报价总金额">
            <span class="amount-text">¥{{ formatAmount(detail.total_amount) }}</span>
          </a-descriptions-item>
          <a-descriptions-item label="创建时间">{{ detail.create_time }}</a-descriptions-item>

          <a-descriptions-item label="相关说明(货期)" :span="2">
            <span class="remark-text">{{ detail.delivery_note || '-' }}</span>
          </a-descriptions-item>
          <a-descriptions-item label="相关开票说明" :span="2">
            <span class="remark-text">{{ detail.invoice_note || '-' }}</span>
          </a-descriptions-item>

          <!-- 操作行:业务操作集中放置,状态条件显隐与业务规则不变 -->
          <a-descriptions-item label="操作" :span="2">
            <a-space :size="8" wrap>
              <!-- 成交:弹确认框展示摘要并可改订单名称,确认后自动生成销售订单 -->
              <a-button
                v-if="detail.biz_status !== QuoteBizStatus.SUCCESS"
                type="primary"
                size="small"
                @click="successOpen = true"
              >
                生成销售单
              </a-button>
              <!-- 状态改回:未成交可恢复已报价,已报价/成交可标记未成交(已生成订单保留) -->
              <a-button
                v-if="detail.biz_status === QuoteBizStatus.FAILED"
                type="primary"
                size="small"
                @click="handleRevertQuoted"
              >
                恢复已报价
              </a-button>
              <a-button v-else @click="handleMarkFailed">未成交</a-button>
              <!-- PDF 预览/下载:服务端按模板实时渲染 -->
              <a-button :loading="pdfLoading" type="primary" size="small" @click="handlePreviewPdf">
                <template #icon><FilePdfOutlined /></template>
                PDF 预览
              </a-button>
              <a-button :loading="pdfLoading" type="primary" size="small" @click="handleDownloadPdf">
                <template #icon><DownloadOutlined /></template>
                PDF 下载
              </a-button>
            </a-space>
          </a-descriptions-item>
        </a-descriptions>

        <!-- 明细行 -->
        <a-table
          class="item-table"
          :columns="itemColumns"
          :data-source="detail.items"
          :pagination="false"
          bordered
          size="small"
          :row-key="(record: QuoteItem) => record.item_id"
          :scroll="{ x: 'max-content' }"
        >
          <template #bodyCell="{ column, record, index }">
            <template v-if="column.key === 'index'">{{ index + 1 }}</template>
            <template v-else-if="column.key === 'price'">¥{{ record.price }}</template>
            <template v-else-if="column.key === 'amount'">
              <span class="amount-text">¥{{ record.amount }}</span>
            </template>
            <template v-else-if="column.key === 'spec1'">{{ record.spec1 || '-' }}</template>
            <template v-else-if="column.key === 'spec2'">{{ record.spec2 || '-' }}</template>
            <template v-else-if="column.key === 'unit'">{{ record.unit || '-' }}</template>
            <template v-else-if="column.key === 'remark'">{{ record.remark || '-' }}</template>
          </template>
          <template #summary>
            <a-table-summary-row>
              <a-table-summary-cell :index="0" :col-span="6" align="right">
                <span class="total-label">合计：</span>
              </a-table-summary-cell>
              <a-table-summary-cell :index="1">
                <span class="amount-text">¥{{ formatAmount(detail.total_amount) }}</span>
              </a-table-summary-cell>
              <a-table-summary-cell :index="2" :col-span="2" />
            </a-table-summary-row>
          </template>
        </a-table>
      </template>
      <a-empty v-else-if="!loading" description="报价单不存在或已删除" />
    </a-spin>

    <!-- 成交确认弹窗:确认后自动生成销售订单,成功后刷新详情并通知列表 -->
    <QuoteSuccessModal v-model:open="successOpen" :quote="detail" @success="handleQuoteSuccess" />
  </a-drawer>
</template>

<script setup lang="ts">
/**
 * 报价单详情抽屉:顶部操作行 + 主表信息 + 明细行表格
 * 操作行集中业务操作(生成销售单/状态改回/PDF 预览下载),列表页操作列仅保留 详情/编辑/删除
 * PDF 由服务端按报价单模板实时渲染并上传 MinIO;预览新窗口打开,下载取二进制按文件名保存
 */
import { ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import { DownloadOutlined, FilePdfOutlined } from '@ant-design/icons-vue';
import { quoteApi } from '@/api/quote';
import { useAuthStore } from '@/stores/auth';
import { QUOTE_BIZ_STATUS_COLORS, QUOTE_BIZ_STATUS_LABELS, QuoteBizStatus } from '@/types/quotation';
import { formatAmount } from '@/utils/quote';
import type { QuoteDetail, QuoteItem } from '@/types/quotation';
import QuoteSuccessModal from '@/components/quote/QuoteSuccessModal.vue';

/** 明细表列定义 */
const itemColumns = [
  { title: '序号', key: 'index', width: 56 },
  { title: '产品名称', dataIndex: 'product_name', key: 'product_name', width: 160 },
  { title: '详情规格1', key: 'spec1', width: 120 },
  { title: '详情规格2', key: 'spec2', width: 120 },
  { title: '单位', key: 'unit', width: 64 },
  { title: '数量', dataIndex: 'quantity', key: 'quantity', width: 80, align: 'right' as const },
  { title: '单价', key: 'price', width: 90, align: 'right' as const },
  { title: '金额', key: 'amount', width: 110, align: 'right' as const },
  { title: '备注', key: 'remark', width: 120 },
];

interface Props {
  /** 抽屉可见性(v-model:open) */
  open: boolean;
  /** 目标报价单 ID */
  quoteId: string;
}

interface Emits {
  (e: 'update:open', value: boolean): void;
  /** 业务操作(成交/状态改回)成功,通知父级刷新列表 */
  (e: 'success'): void;
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const authStore = useAuthStore();

const loading = ref(false);
const pdfLoading = ref(false);
const detail = ref<QuoteDetail | null>(null);

// ============ 成交确认弹窗 ============
const successOpen = ref(false);

/** 成交成功:刷新详情(状态变为成交)并通知列表刷新 */
const handleQuoteSuccess = () => {
  loadDetail();
  emit('success');
};

// ============ 状态流转 ============
/** 标记未成交(已报价/成交 → 未成交;已生成订单保留) */
const handleMarkFailed = async () => {
  const userId = authStore.user?.user_id;
  if (!userId) {
    message.error('用户信息缺失,请重新登录后再试');
    return;
  }
  try {
    await quoteApi.updateStatus({ user_id: userId, quote_id: props.quoteId, biz_status: QuoteBizStatus.FAILED });
    message.success('已标记为未成交');
    loadDetail();
    emit('success');
  } catch {
    // 错误已由全局拦截器提示
  }
};

/** 恢复已报价(未成交 → 已报价) */
const handleRevertQuoted = async () => {
  const userId = authStore.user?.user_id;
  if (!userId) {
    message.error('用户信息缺失,请重新登录后再试');
    return;
  }
  try {
    await quoteApi.updateStatus({ user_id: userId, quote_id: props.quoteId, biz_status: QuoteBizStatus.QUOTED });
    message.success('已恢复为已报价');
    loadDetail();
    emit('success');
  } catch {
    // 错误已由全局拦截器提示
  }
};

/** 加载报价单详情 */
const loadDetail = async () => {
  loading.value = true;
  try {
    const res = await quoteApi.detail(props.quoteId);
    detail.value = res.datas;
  } catch {
    detail.value = null;
  } finally {
    loading.value = false;
  }
};

/** 获取当前报价单 PDF(返回地址与文件名) */
const fetchPdf = async (): Promise<{ url: string; file_name: string } | null> => {
  pdfLoading.value = true;
  try {
    const res = await quoteApi.pdf(props.quoteId);
    return res.datas ?? null;
  } catch {
    return null;
  } finally {
    pdfLoading.value = false;
  }
};

/** PDF 预览:新窗口打开 MinIO 地址 */
const handlePreviewPdf = async () => {
  const datas = await fetchPdf();
  if (!datas) return;
  window.open(datas.url, '_blank');
};

/** PDF 下载:取二进制后按文件名保存(浏览器直接打开 PDF 时 download 属性不生效) */
const handleDownloadPdf = async () => {
  const datas = await fetchPdf();
  if (!datas) return;
  try {
    const blob = await (await fetch(datas.url)).blob();
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = datas.file_name;
    link.click();
    URL.revokeObjectURL(link.href);
  } catch {
    message.error('PDF下载失败,请重试');
  }
};

watch(
  () => [props.open, props.quoteId],
  ([open]) => {
    if (open && props.quoteId) {
      detail.value = null;
      loadDetail();
    }
  },
);
</script>

<style scoped lang="scss">
.item-table {
  margin-top: 16px;
}

.amount-text {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.total-label {
  font-weight: 600;
}

/* 说明类文本:保留编辑时输入的换行 */
.remark-text {
  display: inline-block;
  white-space: pre-wrap;
}
</style>
