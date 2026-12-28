<template>
  <div class="page">
    <div class="page-head">
      <!-- 筛选条件与查询/重置 -->
      <a-space :size="12" wrap>
        <a-select
          v-model:value="filterStatus"
          placeholder="合同状态"
          allow-clear
          style="width: 120px"
          :options="statusOptions"
          @change="handleSearch"
        />

        <a-input
          v-model:value="filterKeyword"
          :placeholder="keywordPlaceholder"
          style="width: 240px"
          allow-clear
          @press-enter="handleSearch"
        />

        <a-button type="primary" @click="handleSearch">查询</a-button>
        <a-button @click="handleReset">重置</a-button>
        <a-button type="primary" @click="openForm(null)">
          <template #icon><PlusOutlined /></template>
          新建{{ categoryLabel }}合同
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
        :row-key="(record: ContractListItem) => record.contract_id"
        :scroll="{ x: scrollX }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'sub_type'">
            {{ record.sub_type || '-' }}
          </template>

          <template v-else-if="column.key === 'description'">
            <a-tooltip :title="record.description" placement="topLeft">
              <span>{{ record.description || '-' }}</span>
            </a-tooltip>
          </template>

          <template v-else-if="column.key === 'counterparty'">
            {{ record.counterparty || '-' }}
          </template>

          <template v-else-if="column.key === 'end_date'">
            {{ record.end_date || '-' }}
          </template>

          <template v-else-if="column.key === 'planned_end_date'">
            {{ record.planned_end_date || '-' }}
          </template>

          <template v-else-if="column.key === 'total_amount'">
            <span class="amount-text">{{ record.total_amount ? `¥${record.total_amount}` : '-' }}</span>
          </template>

          <template v-else-if="column.key === 'remind_date'">
            <span class="remind-cell">
              {{ (record as ContractListItem).remind_date || '-' }}
              <!-- 催款提醒:窗口内未到期橙色感叹号,已过期红色感叹号(已终止合同不显示) -->
              <a-tooltip
                v-if="remindState(record as ContractListItem).type !== 'none'"
                :title="remindState(record as ContractListItem).text"
              >
                <WarningOutlined v-if="remindState(record as ContractListItem).type === 'soon'" class="remind-soon" />
                <ExclamationCircleFilled v-else class="remind-overdue" />
              </a-tooltip>
            </span>
          </template>

          <template v-else-if="column.key === 'contract_status'">
            <a-tag :color="CONTRACT_STATUS_COLORS[record.contract_status] || 'default'">
              {{ CONTRACT_STATUS_LABELS[record.contract_status] || '-' }}
            </a-tag>
          </template>

          <template v-else-if="column.key === 'action'">
            <!-- 操作列只留 详情/编辑/删除,业务操作进详情抽屉操作行 -->
            <a-space :size="4">
              <a-button type="link" size="small" @click="openDetail(record as ContractListItem)">详情</a-button>
              <a-button type="link" size="small" @click="openForm(record as ContractListItem)">编辑</a-button>
              <a-popconfirm
                title="确定要删除此合同吗？"
                ok-text="删除"
                cancel-text="取消"
                @confirm="handleDelete(record as ContractListItem)"
              >
                <a-button type="link" size="small" danger>删除</a-button>
              </a-popconfirm>
            </a-space>
          </template>
        </template>
      </a-table>
    </a-card>

    <!-- 新建/修改合同弹窗(分类由本页固定) -->
    <ContractFormModal v-model:open="formOpen" :category="category" :contract="formTarget" @success="loadList" />

    <!-- 合同详情抽屉(终止/恢复、绑定/解绑发票在抽屉操作行内) -->
    <ContractDetailDrawer v-model:open="detailOpen" :contract-id="detailId" @success="loadList" />
  </div>
</template>

<script setup lang="ts">
/**
 * 合同列表页(按分类参数化,五个分类页面共用本组件)
 * - 分类固定传入,决定列表列与新建入口;筛选=合同状态下拉+关键字(编号/对方单位/描述)
 * - 默认按签订日期降序;预催款日期列带催款提醒两态感叹号(收入类)
 * - 操作列仅保留 详情/编辑/删除;业务操作收纳至详情抽屉操作行
 */
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { message } from 'ant-design-vue';
import { ExclamationCircleFilled, PlusOutlined, WarningOutlined } from '@ant-design/icons-vue';
import { useAuthStore } from '@/stores/auth';
import { contractApi } from '@/api/contract';
import ContractFormModal from '@/components/contract/ContractFormModal.vue';
import ContractDetailDrawer from '@/components/contract/ContractDetailDrawer.vue';
import {
  CONTRACT_CATEGORY_LABELS,
  CONTRACT_STATUS_COLORS,
  CONTRACT_STATUS_LABELS,
  ContractCategory,
} from '@/types/contract';
import type { ContractListItem, ContractListQuery } from '@/types/contract';
import { getRemindState } from '@/utils/contract';

interface Props {
  /** 合同分类(路由固定传入) */
  category: number;
}

const props = defineProps<Props>();

const route = useRoute();
const authStore = useAuthStore();

/** 分类中文名 */
const categoryLabel = computed(() => CONTRACT_CATEGORY_LABELS[props.category] || '-');

/** 收入/支出类为商务分类(展示对方单位/金额/日期组) */
const isBiz = computed(() => props.category === ContractCategory.INCOME || props.category === ContractCategory.EXPENSE);
const isIncome = computed(() => props.category === ContractCategory.INCOME);

/** 关键字搜索提示 */
const keywordPlaceholder = computed(() => (isBiz.value ? '合同编号/对方单位/描述' : '合同编号/描述'));

/** 表格列定义 */
interface ColumnDef {
  title: string;
  dataIndex?: string;
  key: string;
  width?: number;
  align?: 'left' | 'right' | 'center';
  fixed?: 'left' | 'right';
  ellipsis?: boolean;
}

/** 列表列:极简三类不展示商务列;收入类额外展示预催款提醒列 */
const columns = computed<ColumnDef[]>(() => {
  const base: ColumnDef[] = [
    { title: '合同编号', dataIndex: 'contract_no', key: 'contract_no', width: 120, fixed: 'left' },
    { title: '子类型', dataIndex: 'sub_type', key: 'sub_type', width: 110 },
    { title: '描述', dataIndex: 'description', key: 'description', width: 250, ellipsis: true },
  ];
  if (isBiz.value) {
    base.push(
      { title: '对方单位', dataIndex: 'counterparty', key: 'counterparty', width: 220, ellipsis: true },
      { title: '签订日期', dataIndex: 'sign_date', key: 'sign_date', width: 100 },
      { title: '合同总额', dataIndex: 'total_amount', key: 'total_amount', width: 110, align: 'right' },
      { title: '终止日期', dataIndex: 'end_date', key: 'end_date', width: 100 },
    );
  } else {
    base.push({ title: '签订日期', dataIndex: 'sign_date', key: 'sign_date', width: 100 });
  }
  if (isIncome.value) {
    base.push(
      { title: '预结束日', dataIndex: 'planned_end_date', key: 'planned_end_date', width: 100 },
      { title: '预催款日期', dataIndex: 'remind_date', key: 'remind_date', width: 130 },
    );
  }
  base.push(
    { title: '状态', key: 'contract_status', width: 90 },
    { title: '操作', key: 'action', width: 150, fixed: 'right' },
  );
  return base;
});

// ============ 列表状态 ============
const loading = ref(false);
const records = ref<ContractListItem[]>([]);
const pageIndex = ref(1);
const pageSize = ref(10);
const total = ref(0);

// ============ 筛选状态 ============
/** 合同状态筛选:undefined-全部 */
const filterStatus = ref<number | undefined>(undefined);
const filterKeyword = ref('');

/** 状态下拉选项 */
const statusOptions = Object.entries(CONTRACT_STATUS_LABELS).map(([value, label]) => ({
  label,
  value: Number(value),
}));

/** 催款提醒三态计算(收入类预催款日期列) */
const remindState = (record: ContractListItem) => getRemindState(record.remind_date, record.contract_status);

/** 加载合同列表(服务端分页);翻页/筛选/刷新共用 */
const loadList = async () => {
  loading.value = true;
  try {
    const query: ContractListQuery = {
      pageIndex: pageIndex.value,
      pageSize: pageSize.value,
      category: props.category,
    };
    if (filterStatus.value) {
      query.contract_status = filterStatus.value;
    }
    const keyword = filterKeyword.value.trim();
    if (keyword) {
      query.keyword = keyword;
    }

    const res = await contractApi.list(query);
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
  filterStatus.value = undefined;
  filterKeyword.value = '';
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
/** 编辑目标合同,null 表示新建 */
const formTarget = ref<ContractListItem | null>(null);

const openForm = (record: ContractListItem | null) => {
  formTarget.value = record;
  formOpen.value = true;
};

// ============ 详情抽屉 ============
const detailOpen = ref(false);
const detailId = ref('');

const openDetail = (record: ContractListItem) => {
  detailId.value = record.contract_id;
  detailOpen.value = true;
};

/** 删除合同(popconfirm 二次确认 → 软删除 → 成功后刷新列表,末页删空自动回退一页) */
const handleDelete = async (record: ContractListItem) => {
  const userId = authStore.user?.user_id;
  if (!userId) {
    message.error('用户信息缺失,请重新登录后再试');
    return;
  }
  try {
    await contractApi.delete({ user_id: userId, contract_id: record.contract_id });
    message.success('删除成功');
    if (records.value.length === 1 && pageIndex.value > 1) {
      pageIndex.value -= 1;
    }
    loadList();
  } catch {
    // 错误已由全局拦截器提示
  }
};

const scrollX = computed(() => columns.value.reduce((sum, col) => sum + (col.width || 0), 0) + 200);

onMounted(() => {
  loadList();
});

// 五个分类菜单复用本组件,路由切换时组件实例被复用(不会重新 mounted),
// 监听路由变化重置筛选并重新加载,保证菜单切换后按新分类加载数据(同生产管理三页面的处理)
watch(
  () => route.path,
  () => {
    filterStatus.value = undefined;
    filterKeyword.value = '';
    pageIndex.value = 1;
    loadList();
  },
);
</script>

<style scoped lang="scss">
.page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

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
