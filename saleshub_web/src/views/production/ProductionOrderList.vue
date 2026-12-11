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
        <a-tab-pane v-for="opt in tabStatusOptions" :key="String(opt.value)" :tab="opt.label" />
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
            <a-space :size="4">
              <a-button type="link" size="small" @click="openDetail(record as ProductionOrder)">详情</a-button>
              <!-- 编辑:仅 admin 且待生产状态(产品行/BOM 生产开始后不可变更) -->
              <a-button
                v-if="isAdmin && canEdit(record as ProductionOrder)"
                type="link"
                size="small"
                @click="openEdit(record as ProductionOrder)"
              >
                编辑
              </a-button>
              <!-- 出库:仅 admin 且待出库状态(与详情抽屉一致) -->
              <a-button
                v-if="isAdmin && record.production_status === ProductionStatus.AWAIT_SHIP"
                type="link"
                size="small"
                @click="openStockOut(record as ProductionOrder)"
              >
                出库
              </a-button>
              <a-popconfirm
                v-if="isAdmin && canCancel(record as ProductionOrder)"
                title="确认取消该生产订单?"
                @confirm="handleCancel(record as ProductionOrder)"
              >
                <a-button type="link" size="small" danger>取消</a-button>
              </a-popconfirm>
              <!-- 删除:仅 admin,已出库不可删(物料已扣需保留追溯) -->
              <a-popconfirm
                v-if="isAdmin && canDelete(record as ProductionOrder)"
                title="确认删除该生产订单?"
                @confirm="handleDelete(record as ProductionOrder)"
              >
                <a-button type="link" size="small" danger>删除</a-button>
              </a-popconfirm>
            </a-space>
          </template>
        </template>
      </a-table>
    </a-card>

    <!-- 创建生产订单弹窗 -->
    <ProductionCreateModal v-model:open="createOpen" @success="loadList" />

    <!-- 编辑生产订单弹窗(仅待生产状态) -->
    <ProductionEditModal v-model:open="editOpen" :production-id="editId" @success="loadList" />

    <!-- 订单出库弹窗(待出库状态;出库成功后刷新列表) -->
    <ProductionStockOutModal v-model:open="stockOutOpen" :production-id="stockOutId" @success="loadList" />

    <!-- 生产订单详情抽屉 -->
    <ProductionDetailDrawer v-model:open="detailOpen" :production-id="detailId" :user-options="userOptions" />
  </div>
</template>

<script setup lang="ts">
/**
 * 生产订单列表页(生成制作/检验/包装三个菜单共用)
 * - 生成制作:全部状态页签 + 创建入口;检验:固定检验中;包装:固定包装中/待出库
 * - 列表筛选 + 详情抽屉(步骤/检验/包装操作);取消仅 admin 且非终态
 */
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { message } from 'ant-design-vue';
import { PlusOutlined } from '@ant-design/icons-vue';
import { productionApi } from '@/api/production';
import { PRODUCTION_STATUS_COLORS, PRODUCTION_STATUS_LABELS, ProductionStatus } from '@/types/production';
import type { ProductionOrder, ProductionListQuery } from '@/types/production';
import { userApi } from '@/api/user';
import { useAuthStore } from '@/stores/auth';
import ProductionCreateModal from '@/components/production/ProductionCreateModal.vue';
import ProductionEditModal from '@/components/production/ProductionEditModal.vue';
import ProductionDetailDrawer from '@/components/production/ProductionDetailDrawer.vue';
import ProductionStockOutModal from '@/components/production/ProductionStockOutModal.vue';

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
const route = useRoute();

const columns = [
  { title: '生产单号', dataIndex: 'production_no', key: 'production_no', width: 130, fixed: 'left' as const },
  { title: '关联订单', dataIndex: 'sales_order_no', key: 'sales_order_no', width: 130 },
  { title: '产品', key: 'products', width: 240, ellipsis: true },
  { title: '生产状态', key: 'production_status', width: 100 },
  { title: '备注', dataIndex: 'remark', key: 'remark', width: 180, ellipsis: true },
  { title: '创建时间', dataIndex: 'create_time', key: 'create_time', width: 170 },
  { title: '操作', key: 'action', width: 170, fixed: 'right' as const },
];

/** 页签状态(排除取消,取消单在"全部"中可见) */
const tabStatusOptions = Object.entries(PRODUCTION_STATUS_LABELS).map(([value, label]) => ({
  label,
  value: Number(value),
}));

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

/** 可编辑:仅待生产(生产开始后产品行/BOM 不可变更) */
const canEdit = (record: ProductionOrder) => record.production_status === ProductionStatus.PENDING;

/** 可删除:非已出库(物料已扣需保留追溯),已取消单可删除清理 */
const canDelete = (record: ProductionOrder) => record.production_status === ProductionStatus.CANCELLED;

/** 可取消:非已出库/已取消 */
const canCancel = (record: ProductionOrder) =>
  record.production_status !== ProductionStatus.SHIPPED && record.production_status !== ProductionStatus.CANCELLED;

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

const handleDelete = async (record: ProductionOrder) => {
  if (!authStore.user) return;
  try {
    const res = await productionApi.deleteProduction({
      user_id: authStore.user.user_id,
      production_id: record.production_id,
    });
    if (res.result === 0) {
      message.success('删除成功');
      // 当前页删至最后一条且不在第一页时回退一页,避免看到空页
      if (records.value.length === 1 && pageIndex.value > 1) {
        pageIndex.value -= 1;
      }
      loadList();
    } else {
      message.error(res.msg || '删除失败');
    }
  } catch {
    // 错误已由全局拦截器提示
  }
};

// ============ 编辑弹窗 ============
const editOpen = ref(false);
const editId = ref('');

const openEdit = (record: ProductionOrder) => {
  editId.value = record.production_id;
  editOpen.value = true;
};

// ============ 出库弹窗(待出库状态) ============
const stockOutOpen = ref(false);
const stockOutId = ref('');

const openStockOut = (record: ProductionOrder) => {
  stockOutId.value = record.production_id;
  stockOutOpen.value = true;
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

// 生成制作/检验/包装三个菜单复用本组件,路由切换时组件实例被复用(不会重新 mounted),
// 监听路由变化重置筛选并重新加载,保证菜单切换后数据实时生效
watch(
  () => route.path,
  () => {
    filterKeyword.value = '';
    filterStatus.value = undefined;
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

.list-tabs :deep(.ant-tabs-nav) {
  margin-bottom: 0;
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
