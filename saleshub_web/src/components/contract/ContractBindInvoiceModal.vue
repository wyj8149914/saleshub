<template>
  <a-modal
    :open="open"
    :title="bindTitle"
    :confirm-loading="loading"
    :mask-closable="false"
    width="920px"
    ok-text="确认绑定"
    cancel-text="取消"
    @ok="handleSubmit"
    @cancel="handleCancel"
  >
    <a-alert type="info" show-icon class="bind-tip" :message="bindTip" />

    <a-input-search v-model:value="keyword" placeholder="搜索发票号码/销售方/购买方" class="list-search" allow-clear />

    <a-table
      :columns="columns"
      :data-source="filteredInvoices"
      :loading="loadingList"
      :row-selection="rowSelection"
      :pagination="false"
      size="small"
      bordered
      :row-key="(record: Invoice) => record.invoice_id"
      :scroll="{ x: 'max-content', y: 320 }"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'sub_type_desc'">
          {{ record.sub_type_desc || '-' }}
        </template>

        <template v-else-if="column.key === 'total_amount'">
          <span class="amount-text">{{ record.total_amount ? `¥${record.total_amount}` : '-' }}</span>
        </template>

        <template v-else-if="column.key === 'invoice_date'">
          {{ formatDatePart(record.invoice_date) }}
        </template>

        <template v-else-if="column.key === 'seller_name'">
          {{ record.seller_name || '-' }}
        </template>

        <template v-else-if="column.key === 'buyer_name'">
          {{ record.buyer_name || '-' }}
        </template>
      </template>
    </a-table>

    <div class="selected-count">已选 {{ selectedIds.length }} 张发票</div>
  </a-modal>
</template>

<script setup lang="ts">
/**
 * 合同绑定发票弹窗(多选)
 * - 收入合同只列销项发票、支出合同只列进项发票(进销项方向固定传入 /invoice/list)
 * - 已绑定到本合同的发票在前端过滤不展示;纯引用绑定,不改发票任何状态
 */
import { computed, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import { useAuthStore } from '@/stores/auth';
import { contractApi } from '@/api/contract';
import { invoiceApi } from '@/api/invoice';
import { ContractCategory } from '@/types/contract';
import type { Invoice } from '@/types/invoice';

interface Props {
  /** 弹窗可见性(v-model:open) */
  open: boolean;
  /** 目标合同 ID */
  contractId: string;
  /** 合同分类(决定可选发票方向) */
  category: number;
  /** 已绑定的发票 ID 列表(在候选列表中过滤) */
  boundIds: string[];
}

interface Emits {
  (e: 'update:open', value: boolean): void;
  (e: 'success'): void;
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const authStore = useAuthStore();

const loading = ref(false);
const loadingList = ref(false);
/** 候选发票列表(已按方向过滤) */
const invoices = ref<Invoice[]>([]);
/** 本地关键字过滤(发票号码/销售方/购买方) */
const keyword = ref('');
/** 已选发票 ID(表格多选) */
const selectedIds = ref<string[]>([]);

/** 候选列表标题与提示文案 */
const bindTitle = computed(() => (props.category === ContractCategory.INCOME ? '绑定销项发票' : '绑定进项发票'));
const bindTip = computed(
  () =>
    `为合同选择${props.category === ContractCategory.INCOME ? '销项' : '进项'}发票,可多选;绑定不会修改发票的报税/报销状态`,
);

/** 候选发票表格列 */
const columns = [
  { title: '发票号码', dataIndex: 'invoice_number', key: 'invoice_number', width: 200, fixed: 'left' as const },
  { title: '发票类型', dataIndex: 'sub_type_desc', key: 'sub_type_desc', width: 170, ellipsis: true },
  { title: '价税合计', dataIndex: 'total_amount', key: 'total_amount', width: 110, align: 'right' as const },
  { title: '开票日期', dataIndex: 'invoice_date', key: 'invoice_date', width: 110 },
  { title: '销售方', dataIndex: 'seller_name', key: 'seller_name', ellipsis: true },
  { title: '购买方', dataIndex: 'buyer_name', key: 'buyer_name', ellipsis: true },
];

/** 过滤掉已绑定发票并按关键字模糊匹配后的候选列表 */
const filteredInvoices = computed(() => {
  const bound = new Set(props.boundIds);
  const kw = keyword.value.trim().toLowerCase();
  return invoices.value.filter((inv) => {
    if (bound.has(inv.invoice_id)) return false;
    if (!kw) return true;
    return (
      inv.invoice_number.toLowerCase().includes(kw) ||
      (inv.seller_name ?? '').toLowerCase().includes(kw) ||
      (inv.buyer_name ?? '').toLowerCase().includes(kw)
    );
  });
});

/** 表格多选配置 */
const rowSelection = computed(() => ({
  type: 'checkbox' as const,
  selectedRowKeys: selectedIds.value,
  onChange: (keys: (string | number)[]) => {
    selectedIds.value = keys.map(String);
  },
}));

/** 加载候选发票列表(按分类固定方向) */
const loadInvoices = async () => {
  loadingList.value = true;
  try {
    const direction = props.category === ContractCategory.INCOME ? 2 : 1;
    const res = await invoiceApi.list({
      pageIndex: 1,
      pageSize: 200,
      invoice_direction: direction,
    });
    invoices.value = res.datas.items || [];
  } catch {
    invoices.value = [];
  } finally {
    loadingList.value = false;
  }
};

/** 确认绑定:多选发票 ID 提交,服务端合并去重 */
const handleSubmit = async () => {
  if (!selectedIds.value.length) {
    message.warning('请至少选择一张发票');
    return;
  }
  const userId = authStore.user?.user_id;
  if (!userId) {
    message.error('用户信息缺失,请重新登录后再试');
    return;
  }
  loading.value = true;
  try {
    const res = await contractApi.bindInvoice({
      user_id: userId,
      contract_id: props.contractId,
      invoice_ids: selectedIds.value,
    });
    if (res.result === 0) {
      message.success('发票绑定成功');
      emit('update:open', false);
      emit('success');
    }
  } catch {
    // 失败已由全局拦截器提示
  } finally {
    loading.value = false;
  }
};

const handleCancel = () => {
  emit('update:open', false);
};

/** 开票日期仅展示日期部分 */
const formatDatePart = (date: string | null): string => {
  if (!date) return '-';
  return date.slice(0, 10);
};

watch(
  () => props.open,
  (val) => {
    if (val) {
      keyword.value = '';
      selectedIds.value = [];
      loadInvoices();
    }
  },
);
</script>

<style scoped lang="scss">
.bind-tip {
  margin-bottom: 12px;
}

.list-search {
  margin-bottom: 12px;
}

.amount-text {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.selected-count {
  margin-top: 12px;
  font-size: 13px;
  color: #71717a;
}
</style>
