<template>
  <div class="page">
    <div class="page-head">
      <a-space :size="12" wrap>
        <a-input
          v-model:value="filterKeyword"
          placeholder="生产单号/销售单号/产品名称"
          style="width: 240px"
          allow-clear
          @search="handleSearch"
        />
        <a-button type="primary" @click="handleSearch">查询</a-button>
        <a-button @click="handleReset">重置</a-button>
        <!-- 创建入口:仅 admin 且未固定状态过滤的页面(生成制作) -->
        <a-button v-if="isAdmin && !fixedStatusList" type="primary" @click="createOpen = true">
          <template #icon><PlusOutlined /></template>
          创建生产订单
        </a-button>
      </a-space>
    </div>

    <a-card :bordered="false" class="table-card">
      <!-- 状态页签:固定过滤页面(检验/包装)不显示 -->
      <a-tabs v-if="!fixedStatusList" v-model:active-key="statusTabKey" class="list-tabs" @change="handleSearch">
        <a-tab-pane key="all" tab="全部" />
        <a-tab-pane
          v-for="opt in tabStatusOptions"
          :key="String(opt.value)"
          :tab="opt.label"
        />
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
        :row-key="(record: ProductionOrder) => record.production_id"
        :scroll="{ x: 'max-content' }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'products'">
            {{ record.products || '-' }}
          </template>

          <template v-else-if="column.key === 'production_status'">
            <a-tag :color="PRODUCTION_STATUS_COLORS[record.production_status] || 'default'">
              {{ PRODUCTION_STATUS_LABELS[record.production_status] || '-' }}
            </a-tag>
          </template>

          <template v-else-if="column.key === 'action'">
            <div class="action-grid">
              <a-button type="link" size="small" @click="openDetail(record as ProductionOrder)">详情</a-button>
              <a-popconfirm
                v-if="isAdmin && canCancel(record as ProductionOrder)"
                title="确认取消该生产订单?"
                @confirm="handleCancel(record as ProductionOrder)"
              >
                <a-button type="link" size="small" danger>取消</a-button>
              </a-popconfirm>
            </div>
          </template>
        </template>
      </a-table>
    </a-card>

    <!-- 创建生产订单弹窗 -->
    <ProductionCreateModal v-model:open="createOpen" @success="loadList" />

    <!-- 生产订单详情抽屉 -->
    <ProductionDetailDrawer
      v-model:open="detailOpen"
      :production-id="detailId"
      :user-options="userOptions"
    />
  </div>
</template>

<script setup lang="ts">
/**
 * 生产订单列表页(生成制作/检验/包装三个菜单共用)
 * - 生成制作:全部状态页签 + 创建入口;检验:固定检验中;包装:固定包装中/待发货
 * - 列表筛选 + 详情抽屉(步骤/检验/包装操作);取消仅 admin 且非终态
 */
import { computed, onMounted, ref } from 'vue';
import { message } from 'ant-design-vue';
import { PlusOutlined } from '@ant-design/icons-vue';
import { productionApi } from '@/api/production';
import {
  PRODUCTION_STATUS_COLORS,
  PRODUCTION_STATUS_LABELS,
  ProductionStatus,
} from '@/types/production';
import type { ProductionOrder, ProductionListQuery } from '@/types/production';
import { userApi } from '@/api/user';
import { useAuthStore } from '@/stores/auth';
import ProductionCreateModal from '@/components/production/ProductionCreateModal.vue';
import ProductionDetailDrawer from '@/components/production/ProductionDetailDrawer.vue';

interface UserOption {
  label: string;
  value: string;
}

interface Props {
  /** 固定的状态过滤列表(检验页传[3],包装页传[4,5];不传显示全部状态页签) */
  fixedStatusList?: number[];
}

const props = defineProps<Props>();
const authStore = useAuthStore();
const isAdmin = computed(() => authStore.isAdmin);

const columns = [
  { title: '生产单号', dataIndex: 'production_no', key: 'production_no', width: 130, fixed: 'left' as const },
  { title: '关联订单', dataIndex: 'sales_order_no', key: 'sales_order_no', width: 130 },
  { title: '产品', key: 'products', width: 240, ellipsis: true },
  { title: '生产状态', key: 'production_status', width: 100 },
  { title: '备注', dataIndex: 'remark', key: 'remark', width: 180, ellipsis: true },
  { title: '创建时间', dataIndex: 'create_time', key: 'create_time', width: 170 },
  { title: '操作', key: 'action', width: 120, fixed: 'right' as const },
];

/** 页签状态(排除取消,取消单在"全部"中可见) */
const tabStatusOptions = Object.entries(PRODUCTION_STATUS_LABELS)
  .filter(([value]) => Number(value) !== ProductionStatus.CANCELLED)
  .map(([value, label]) => ({ label, value: Number(value) }));

// ============ 列表状态 ============
const loading = ref(false);
const records = ref<ProductionOrder[]>([]);
const pageIndex = ref(1);
const pageSize = ref(10);
const total = ref(0);
const filterKeyword = ref('');
/** 状态筛选:undefined-全部(或固定过滤页) */
const filterStatus = ref<number | undefined>(undefined);

/** 状态页签 activeKey 与 filterStatus 双向同步 */
const statusTabKey = computed<string | number>({
  get: () => (filterStatus.value === undefined ? 'all' : String(filterStatus.value)),
  set: (key) => {
    filterStatus.value = key === 'all' ? undefined : Number(key);
  },
});

/** 加载列表(服务端分页) */
const loadList = async () => {
  loading.value = true;
  try {
    const query: ProductionListQuery = {
      pageIndex: pageIndex.value,
      pageSize: pageSize.value,
    };
    // 固定过滤优先(检验/包装页),否则按页签状态
    if (props.fixedStatusList?.length) {
      query.production_status_list = props.fixedStatusList.join(',');
    } else if (filterStatus.value) {
      query.production_status = filterStatus.value;
    }
    const keyword = filterKeyword.value.trim();
    if (keyword) {
      query.keyword = keyword;
    }
    const res = await productionApi.list(query);
    records.value = res.datas.items || [];
    total.value = res.datas.total || 0;
  } catch {
    // 错误已由全局拦截器提示
  } finally {
    loading.value = false;
  }
};

const handleSearch = () => {
  pageIndex.value = 1;
  loadList();
};

const handleReset = () => {
  filterKeyword.value = '';
  filterStatus.value = undefined;
  pageIndex.value = 1;
  loadList();
};

const handlePageChange = (page: number, size: number) => {
  pageIndex.value = page;
  pageSize.value = size;
  loadList();
};

// ============ 操作 ============

/** 可取消:非已发货/已取消 */
const canCancel = (record: ProductionOrder) =>
  record.production_status !== ProductionStatus.SHIPPED &&
  record.production_status !== ProductionStatus.CANCELLED;

const handleCancel = async (record: ProductionOrder) => {
  if (!authStore.user) return;
  try {
    const res = await productionApi.cancel({
      user_id: authStore.user.user_id,
      production_id: record.production_id,
    });
    if (res.result === 0) {
      message.success('已取消');
      loadList();
    } else {
      message.error(res.msg || '取消失败');
    }
  } catch {
    // 错误已由全局拦截器提示
  }
};

// ============ 详情抽屉 ============
const detailOpen = ref(false);
const detailId = ref('');

const openDetail = (record: ProductionOrder) => {
  detailId.value = record.production_id;
  detailOpen.value = true;
};

// ============ 创建弹窗 ============
const createOpen = ref(false);

// ============ 用户选项缓存(负责人下拉) ============
const userOptions = ref<UserOption[]>([]);

const loadUserOptions = async () => {
  try {
    const res = await userApi.listUsers({ pageIndex: 1, pageSize: 500 });
    userOptions.value = (res.datas.items || []).map((u) => ({
      label: `${u.name} (${u.username})`,
      value: u.user_id,
    }));
  } catch {
    userOptions.value = [];
  }
};

onMounted(() => {
  loadList();
  loadUserOptions();
});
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

.list-tabs :deep(.ant-tabs-nav) {
  margin-bottom: 0;
}

/* 操作列按钮布局 */
.action-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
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
