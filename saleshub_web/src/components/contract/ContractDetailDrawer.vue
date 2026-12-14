<template>
  <a-drawer
    :open="open"
    :title="detail ? `${detail.contract_no} ${detail.description}` : '合同详情'"
    width="760"
    @close="handleClose"
  >
    <a-spin :spinning="loading">
      <template v-if="detail">
        <!-- 操作行:状态切换与发票绑定(业务操作收纳于详情抽屉,操作列只留详情/编辑/删除) -->
        <div class="action-row">
          <a-space :size="8" wrap>
            <a-popconfirm
              v-if="detail.contract_status === ContractStatus.ACTIVE"
              title="确认终止该合同？终止后不再显示催款提醒"
              @confirm="handleUpdateStatus(ContractStatus.TERMINATED)"
            >
              <a-button size="small">终止合同</a-button>
            </a-popconfirm>
            <a-popconfirm v-else title="确认恢复该合同为执行中？" @confirm="handleUpdateStatus(ContractStatus.ACTIVE)">
              <a-button size="small">恢复执行</a-button>
            </a-popconfirm>

            <a-button v-if="isBiz" size="small" type="primary" ghost @click="bindOpen = true"> 绑定发票 </a-button>

            <a-tag :color="CONTRACT_STATUS_COLORS[detail.contract_status] || 'default'">
              {{ CONTRACT_STATUS_LABELS[detail.contract_status] || '-' }}
            </a-tag>
          </a-space>
        </div>

        <!-- 基本信息 -->
        <a-descriptions title="基本信息" :column="2" size="small" bordered class="section">
          <a-descriptions-item label="合同分类">
            {{ CONTRACT_CATEGORY_LABELS[detail.category] || '-' }}
          </a-descriptions-item>
          <a-descriptions-item label="子类型">{{ detail.sub_type || '-' }}</a-descriptions-item>
          <a-descriptions-item label="描述" :span="2">{{ detail.description }}</a-descriptions-item>
          <a-descriptions-item label="签订日期">{{ detail.sign_date }}</a-descriptions-item>
          <a-descriptions-item label="终止日期">{{ detail.end_date || '-' }}</a-descriptions-item>
          <template v-if="isBiz">
            <a-descriptions-item label="对方单位">{{ detail.counterparty || '-' }}</a-descriptions-item>
            <a-descriptions-item label="联系人">
              {{ detail.contact_name || '-' }}
              <span v-if="detail.contact_phone">({{ detail.contact_phone }})</span>
            </a-descriptions-item>
            <a-descriptions-item label="预付金额">
              <span class="amount-text">{{ detail.prepay_amount ? `¥${detail.prepay_amount}` : '-' }}</span>
            </a-descriptions-item>
            <a-descriptions-item label="终付金额">
              <span class="amount-text">{{ detail.final_amount ? `¥${detail.final_amount}` : '-' }}</span>
            </a-descriptions-item>
            <a-descriptions-item label="合同总额(含税)">
              <span class="amount-text">{{ detail.total_amount ? `¥${detail.total_amount}` : '-' }}</span>
            </a-descriptions-item>
          </template>
        </a-descriptions>

        <!-- 收入专属 -->
        <a-descriptions v-if="isIncome" title="开票与催款" :column="2" size="small" bordered class="section">
          <a-descriptions-item label="发票要求">{{ detail.invoice_requirement || '-' }}</a-descriptions-item>
          <a-descriptions-item label="是否开票">
            {{ YES_NO_LABELS[detail.is_invoiced ?? YesNo.NO] }}
          </a-descriptions-item>
          <a-descriptions-item label="预结束日">{{ detail.planned_end_date || '-' }}</a-descriptions-item>
          <a-descriptions-item label="预催款日期">
            <span class="remind-cell">
              {{ detail.remind_date || '-' }}
              <a-tooltip v-if="remindState.type !== 'none'" :title="remindState.text">
                <WarningOutlined v-if="remindState.type === 'soon'" class="remind-soon" />
                <ExclamationCircleFilled v-else class="remind-overdue" />
              </a-tooltip>
            </span>
          </a-descriptions-item>
        </a-descriptions>

        <!-- 支出专属 -->
        <a-descriptions v-if="isExpense" title="付款与收票" :column="2" size="small" bordered class="section">
          <a-descriptions-item label="汇款方式">
            {{ detail.remit_type ? REMIT_TYPE_LABELS[detail.remit_type] || '-' : '-' }}
          </a-descriptions-item>
          <a-descriptions-item label="是否收票">
            {{ YES_NO_LABELS[detail.is_invoice_received ?? YesNo.NO] }}
          </a-descriptions-item>
        </a-descriptions>

        <!-- 单据形态 -->
        <a-descriptions title="单据形态" :column="2" size="small" bordered class="section">
          <a-descriptions-item label="电子合同">
            {{ YES_NO_LABELS[detail.is_electronic] }}
          </a-descriptions-item>
          <a-descriptions-item label="纸质合同">
            {{ YES_NO_LABELS[detail.is_paper] }}
          </a-descriptions-item>
          <a-descriptions-item label="备注" :span="2">{{ detail.remark || '-' }}</a-descriptions-item>
        </a-descriptions>

        <!-- 合同明细(仅收入类) -->
        <template v-if="isIncome">
          <div class="section-title">合同明细</div>
          <a-table
            :columns="itemColumns"
            :data-source="detail.items"
            :pagination="false"
            size="small"
            bordered
            :row-key="(record: ContractItem) => record.item_id"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'product_code'">
                {{ record.product_code || '-' }}
              </template>
              <template v-else-if="column.key === 'sn_codes'">
                <template v-if="record.sn_codes?.length">
                  <a-tag v-for="sn in record.sn_codes" :key="sn" class="sn-tag">{{ sn }}</a-tag>
                </template>
                <span v-else>-</span>
              </template>
            </template>
          </a-table>
        </template>

        <!-- 上传文件 -->
        <div class="section-title">上传文件</div>
        <div v-if="detail.attachments.length" class="attachment-list">
          <div v-for="file in detail.attachments" :key="file.relation_id" class="attachment-item">
            <FileOutlined />
            <a :href="file.url" target="_blank" class="attachment-name">{{ file.file_name }}</a>
          </div>
        </div>
        <a-empty v-else description="暂无附件" :image-style="{ height: '48px' }" />

        <!-- 已绑发票(收入/支出类) -->
        <template v-if="isBiz">
          <div class="section-title">关联发票({{ detail.invoices.length }})</div>
          <a-table
            v-if="detail.invoices.length"
            :columns="invoiceColumns"
            :data-source="detail.invoices"
            :pagination="false"
            size="small"
            bordered
            :row-key="(record: ContractInvoiceBrief) => record.invoice_id"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'invoice_date'">
                {{ record.invoice_date || '-' }}
              </template>
              <template v-else-if="column.key === 'total_amount'">
                <span class="amount-text">{{ record.total_amount ? `¥${record.total_amount}` : '-' }}</span>
              </template>
              <template v-else-if="column.key === 'seller_name'">
                {{ record.seller_name || '-' }}
              </template>
              <template v-else-if="column.key === 'buyer_name'">
                {{ record.buyer_name || '-' }}
              </template>
              <template v-else-if="column.key === 'action'">
                <a-popconfirm title="确认解绑该发票？" @confirm="handleUnbind(record.invoice_id)">
                  <a-button type="link" size="small" danger>解绑</a-button>
                </a-popconfirm>
              </template>
            </template>
          </a-table>
          <a-empty v-else description="暂未关联发票" :image-style="{ height: '48px' }" />
        </template>
      </template>
    </a-spin>
  </a-drawer>

  <!-- 绑定发票弹窗(收入选销项/支出选进项,多选) -->
  <ContractBindInvoiceModal
    v-if="detail"
    v-model:open="bindOpen"
    :contract-id="detail.contract_id"
    :category="detail.category"
    :bound-ids="detail.invoice_ids ?? []"
    @success="handleBindSuccess"
  />
</template>

<script setup lang="ts">
/**
 * 合同详情抽屉:全部字段 + 收入明细/附件/已绑发票
 * 业务操作(终止/恢复、绑定/解绑发票)在抽屉操作行内,操作成功后通知父级刷新列表
 */
import { computed, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import { ExclamationCircleFilled, FileOutlined, WarningOutlined } from '@ant-design/icons-vue';
import { useAuthStore } from '@/stores/auth';
import { contractApi } from '@/api/contract';
import ContractBindInvoiceModal from '@/components/contract/ContractBindInvoiceModal.vue';
import {
  CONTRACT_CATEGORY_LABELS,
  CONTRACT_STATUS_COLORS,
  CONTRACT_STATUS_LABELS,
  REMIT_TYPE_LABELS,
  YES_NO_LABELS,
  ContractCategory,
  ContractStatus,
  YesNo,
} from '@/types/contract';
import type { ContractDetail, ContractInvoiceBrief, ContractItem } from '@/types/contract';
import { getRemindState } from '@/utils/contract';

interface Props {
  /** 抽屉可见性(v-model:open) */
  open: boolean;
  /** 合同 ID */
  contractId: string;
}

interface Emits {
  (e: 'update:open', value: boolean): void;
  (e: 'success'): void;
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const authStore = useAuthStore();

const loading = ref(false);
const detail = ref<ContractDetail | null>(null);
/** 绑定发票弹窗可见性 */
const bindOpen = ref(false);

/** 分类便捷判断 */
const isIncome = computed(() => detail.value?.category === ContractCategory.INCOME);
const isExpense = computed(() => detail.value?.category === ContractCategory.EXPENSE);
const isBiz = computed(() => isIncome.value || isExpense.value);

/** 催款提醒三态(收入类,纯前端按当天计算) */
const remindState = computed(() =>
  detail.value
    ? getRemindState(detail.value.remind_date, detail.value.contract_status)
    : { type: 'none' as const, days: 0, text: '' },
);

/** 明细行表格列(仅收入类) */
const itemColumns = [
  { title: '产品名称', dataIndex: 'product_name', key: 'product_name' },
  { title: '产品编码', dataIndex: 'product_code', key: 'product_code', width: 140 },
  { title: 'SN码', dataIndex: 'sn_codes', key: 'sn_codes', width: 260 },
];

/** 已绑发票表格列 */
const invoiceColumns = [
  { title: '发票号码', dataIndex: 'invoice_number', key: 'invoice_number', width: 190 },
  { title: '开票日期', dataIndex: 'invoice_date', key: 'invoice_date', width: 100 },
  { title: '价税合计', dataIndex: 'total_amount', key: 'total_amount', width: 110, align: 'right' as const },
  { title: '销售方', dataIndex: 'seller_name', key: 'seller_name', ellipsis: true },
  { title: '购买方', dataIndex: 'buyer_name', key: 'buyer_name', ellipsis: true },
  { title: '操作', key: 'action', width: 70 },
];

/** 加载详情 */
const loadDetail = async () => {
  if (!props.contractId) return;
  loading.value = true;
  try {
    const res = await contractApi.detail(props.contractId);
    detail.value = res.datas || null;
  } catch {
    // 错误已由全局拦截器提示
  } finally {
    loading.value = false;
  }
};

/** 终止/恢复合同 */
const handleUpdateStatus = async (target: number) => {
  const userId = authStore.user?.user_id;
  if (!userId || !detail.value) {
    message.error('用户信息缺失,请重新登录后再试');
    return;
  }
  try {
    const res = await contractApi.updateStatus({
      user_id: userId,
      contract_id: detail.value.contract_id,
      contract_status: target,
    });
    if (res.result === 0) {
      message.success(target === ContractStatus.ACTIVE ? '已恢复执行' : '已终止');
      emit('success');
      loadDetail();
    }
  } catch {
    // 失败已由全局拦截器提示
  }
};

/** 解绑发票 */
const handleUnbind = async (invoiceId: string) => {
  const userId = authStore.user?.user_id;
  if (!userId || !detail.value) {
    message.error('用户信息缺失,请重新登录后再试');
    return;
  }
  try {
    const res = await contractApi.unbindInvoice({
      user_id: userId,
      contract_id: detail.value.contract_id,
      invoice_ids: [invoiceId],
    });
    if (res.result === 0) {
      message.success('解绑成功');
      emit('success');
      loadDetail();
    }
  } catch {
    // 失败已由全局拦截器提示
  }
};

/** 绑定发票成功:刷新详情与列表 */
const handleBindSuccess = () => {
  emit('success');
  loadDetail();
};

const handleClose = () => {
  emit('update:open', false);
};

watch(
  () => props.open,
  (val) => {
    if (val) {
      detail.value = null;
      loadDetail();
    }
  },
);
</script>

<style scoped lang="scss">
.action-row {
  display: flex;
  align-items: center;
  margin-bottom: 16px;
}

.section {
  margin-bottom: 8px;
}

.section-title {
  font-size: 14px;
  font-weight: 500;
  color: #52525b;
  margin: 16px 0 8px;
}

.amount-text {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.remind-cell {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

/* 即将到期:橙色感叹号;已过期:红色感叹号 */
.remind-soon {
  color: #faad14;
}

.remind-overdue {
  color: #ff4d4f;
}

.sn-tag {
  margin-bottom: 2px;
}

.attachment-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.attachment-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;

  .attachment-name {
    max-width: 420px;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
}
</style>
