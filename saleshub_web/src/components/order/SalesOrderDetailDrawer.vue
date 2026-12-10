<template>
  <a-drawer
    :open="open"
    title="销售订单详情"
    width="900px"
    :mask-closable="!loading"
    @close="emit('update:open', false)"
  >
    <a-spin :spinning="loading">
      <template v-if="detail">
        <a-descriptions :column="2" bordered size="small">
          <a-descriptions-item label="订单编号" :span="1">{{ detail.order_no }}</a-descriptions-item>
          <a-descriptions-item label="订单名称" :span="1">{{ detail.order_title }}</a-descriptions-item>

          <a-descriptions-item label="客户名称">{{ detail.customer_name }}</a-descriptions-item>
          <a-descriptions-item label="联系人">{{ detail.contact_name || '-' }}</a-descriptions-item>

          <a-descriptions-item label="联系方式">{{ detail.contact_phone }}</a-descriptions-item>
          <a-descriptions-item label="联系地址">{{ detail.contact_address || '-' }}</a-descriptions-item>

          <a-descriptions-item label="订单金额">
            <span class="amount-text">¥{{ detail.amount }}</span>
          </a-descriptions-item>
          <a-descriptions-item label="已收金额">
            <span class="amount-text">¥{{ detail.received_amount }}</span>
          </a-descriptions-item>

          <a-descriptions-item label="收款状态">
            <a-tag :color="PAY_STATUS_COLORS[detail.pay_status] || 'default'">
              {{ PAY_STATUS_LABELS[detail.pay_status] || '-' }}
            </a-tag>
          </a-descriptions-item>
          <a-descriptions-item label="订单状态">
            <a-tag :color="ORDER_STATUS_COLORS[detail.order_status] || 'default'">
              {{ ORDER_STATUS_LABELS[detail.order_status] || '-' }}
            </a-tag>
          </a-descriptions-item>

          <a-descriptions-item label="预交货日期">{{ formatDatePart(detail.delivery_date) }}</a-descriptions-item>
          <a-descriptions-item label="创建时间">{{ detail.create_time }}</a-descriptions-item>

          <!-- 操作行:业务操作集中放置,状态条件显隐与业务规则不变 -->
          <a-descriptions-item label="操作" :span="2">
            <a-space :size="8" wrap>
              <!-- 关联销项发票:已取消订单不可关联 -->
              <a-button
                v-if="detail.order_status !== OrderStatus.CANCELLED"
                type="primary"
                size="small"
                @click="bindInvoiceOpen = true"
              >
                关联发票
              </a-button>
              <!-- 发货:仅 admin,待交货状态可发货(校验关联生产订单全部待发货) -->
              <a-button
                v-if="isAdmin && detail.order_status === OrderStatus.PENDING"
                type="primary"
                size="small"
                @click="shipOpen = true"
              >
                发货
              </a-button>
              <!-- 收款:已收款或已取消订单不可再收款 -->
              <a-button
                v-if="detail.pay_status !== PayStatus.PAID && detail.order_status !== OrderStatus.CANCELLED"
                type="primary"
                size="small"
                @click="receiveOpen = true"
              >
                收款
              </a-button>
              <!-- 状态变更:已取消为终态不可变更 -->
              <a-button
                v-if="detail.order_status !== OrderStatus.CANCELLED"
                type="primary"
                size="small"
                @click="statusOpen = true"
              >
                变更状态
              </a-button>
            </a-space>
          </a-descriptions-item>

          <a-descriptions-item label="备注" :span="2">
            <!-- pre-wrap 保留编辑时 Enter 产生的换行 -->
            <span class="remark-text">{{ detail.remark || '-' }}</span>
          </a-descriptions-item>

          <a-descriptions-item label="合同文件" :span="2">
            <a v-if="detail.contract_url" :href="detail.contract_url" target="_blank" rel="noopener"> 查看合同文件 </a>
            <span v-else>-</span>
          </a-descriptions-item>

          <!-- 发货信息(发货后展示) -->
          <a-descriptions-item label="发货单号" :span="2">
            {{ detail.shipment_no || '-' }}
          </a-descriptions-item>
          <a-descriptions-item label="发货时间" :span="2">
            {{ detail.shipment_time || '-' }}
          </a-descriptions-item>
          <a-descriptions-item label="发货图片" :span="2">
            <div v-if="detail.shipment_image_urls?.length" class="ship-images">
              <a v-for="url in detail.shipment_image_urls" :key="url" :href="url" target="_blank" rel="noopener">
                <img :src="url" class="ship-thumb" />
              </a>
            </div>
            <span v-else>-</span>
          </a-descriptions-item>
        </a-descriptions>

        <!-- 关联生产订单(进度/入口) -->
        <div class="section-head">
          <span class="section-title">生产订单</span>
          <a-button
            v-if="isAdmin && detail.order_status === OrderStatus.PENDING"
            type="primary"
            size="small"
            @click="createOpen = true"
          >
            <template #icon><PlusOutlined /></template>
            创建生产订单
          </a-button>
        </div>
        <a-table
          :columns="productionColumns"
          :data-source="productions"
          :loading="productionsLoading"
          :pagination="false"
          size="small"
          bordered
          row-key="production_id"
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
              <a-button type="link" size="small" @click="openDetail(record as ProductionOrder)"> 详情 </a-button>
            </template>
          </template>
        </a-table>
      </template>
      <a-empty v-else-if="!loading" description="订单不存在或已删除" />
    </a-spin>

    <!-- 创建生产订单弹窗(固定本订单) -->
    <ProductionCreateModal v-model:open="createOpen" :order-id="orderId" @success="loadDetail" />

    <!-- 生产订单详情抽屉 -->
    <ProductionDetailDrawer
      v-model:open="productionDetailOpen"
      :production-id="productionDetailId"
      :user-options="userOptions"
    />

    <!-- 收款弹窗:成功后刷新订单金额/收款状态并通知列表 -->
    <SalesOrderReceiveModal v-model:open="receiveOpen" :order="detail" @success="handleOrderChanged" />

    <!-- 变更状态弹窗 -->
    <SalesOrderStatusModal v-model:open="statusOpen" :order="detail" @success="handleOrderChanged" />

    <!-- 关联销项发票弹窗 -->
    <SalesOrderBindInvoiceModal v-model:open="bindInvoiceOpen" :order="detail" @success="handleOrderChanged" />

    <!-- 发货弹窗 -->
    <ShipModal v-model:open="shipOpen" :order="detail" @success="handleOrderChanged" />
  </a-drawer>
</template>

<script setup lang="ts">
/**
 * 销售订单详情抽屉
 * 打开时按 order_id 拉取详情(含合同/发货信息)与名下生产订单列表;
 * 顶部操作行集中业务操作(关联发票/发货/收款/变更状态),列表页操作列仅保留 详情/编辑/删除;
 * admin 可从本抽屉创建生产订单、查看生产订单详情
 */
import { computed, ref, watch } from 'vue';
import { PlusOutlined } from '@ant-design/icons-vue';
import { salesOrderApi } from '@/api/salesOrder';
import { productionApi } from '@/api/production';
import { userApi } from '@/api/user';
import { ORDER_STATUS_LABELS, PAY_STATUS_LABELS, OrderStatus, PayStatus } from '@/types/salesOrder';
import type { SalesOrderDetail } from '@/types/salesOrder';
import { PRODUCTION_STATUS_COLORS, PRODUCTION_STATUS_LABELS } from '@/types/production';
import type { ProductionOrder } from '@/types/production';
import { useAuthStore } from '@/stores/auth';
import ProductionCreateModal from '@/components/production/ProductionCreateModal.vue';
import ProductionDetailDrawer from '@/components/production/ProductionDetailDrawer.vue';
import SalesOrderReceiveModal from '@/components/order/SalesOrderReceiveModal.vue';
import SalesOrderStatusModal from '@/components/order/SalesOrderStatusModal.vue';
import SalesOrderBindInvoiceModal from '@/components/order/SalesOrderBindInvoiceModal.vue';
import ShipModal from '@/components/order/ShipModal.vue';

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

interface Props {
  /** 抽屉可见性(v-model:open) */
  open: boolean;
  /** 目标订单 ID */
  orderId: string;
}

interface Emits {
  (e: 'update:open', value: boolean): void;
  /** 业务操作(收款/发货/关联发票/变更状态)成功,通知父级刷新列表 */
  (e: 'success'): void;
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();
const authStore = useAuthStore();
/** 是否管理员:创建生产订单仅 admin */
const isAdmin = computed(() => authStore.isAdmin);

const loading = ref(false);
const detail = ref<SalesOrderDetail | null>(null);

/** 名下生产订单列表 */
const productions = ref<ProductionOrder[]>([]);
const productionsLoading = ref(false);

/** 生产订单列表列定义 */
const productionColumns = [
  { title: '生产单号', dataIndex: 'production_no', key: 'production_no', width: 130 },
  { title: '产品', key: 'products', ellipsis: true },
  { title: '生产状态', key: 'production_status', width: 100 },
  { title: '创建时间', dataIndex: 'create_time', key: 'create_time', width: 165 },
  { title: '操作', key: 'action', width: 70 },
];

/** 加载订单详情与名下生产订单 */
const loadDetail = async () => {
  loading.value = true;
  try {
    const res = await salesOrderApi.detail(props.orderId);
    detail.value = res.datas;
  } catch {
    detail.value = null;
  } finally {
    loading.value = false;
  }
  loadProductions();
};

/** 加载名下生产订单列表 */
const loadProductions = async () => {
  productionsLoading.value = true;
  try {
    const res = await productionApi.listByOrder(props.orderId);
    productions.value = res.datas.items || [];
  } catch {
    productions.value = [];
  } finally {
    productionsLoading.value = false;
  }
};

/** 缓存用户选项(生产订单详情抽屉的负责人下拉) */
const userOptions = ref<{ label: string; value: string }[]>([]);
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

// ============ 创建生产订单/详情抽屉 ============
const createOpen = ref(false);
const productionDetailOpen = ref(false);
const productionDetailId = ref('');

// ============ 业务操作弹窗(关联发票/发货/收款/变更状态) ============
const bindInvoiceOpen = ref(false);
const shipOpen = ref(false);
const receiveOpen = ref(false);
const statusOpen = ref(false);

/** 业务操作成功后:刷新订单详情(金额/状态/发票)并通知列表刷新 */
const handleOrderChanged = () => {
  loadDetail();
  emit('success');
};

/** 预交货日期仅展示日期部分 */
const formatDatePart = (date: string): string => {
  return date ? date.slice(0, 10) : '-';
};

const openDetail = (record: ProductionOrder) => {
  productionDetailId.value = (record as ProductionOrder).production_id;
  productionDetailOpen.value = true;
};

watch(
  () => [props.open, props.orderId],
  ([open]) => {
    if (open && props.orderId) {
      detail.value = null;
      productions.value = [];
      loadDetail();
      loadUserOptions();
    }
  },
);
</script>

<style scoped lang="scss">
.amount-text {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 16px 0 8px;
}

.section-title {
  font-size: 14px;
  font-weight: 600;
  color: #18181b;
}

.ship-images {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.ship-thumb {
  width: 64px;
  height: 64px;
  object-fit: cover;
  border-radius: 6px;
  border: 1px solid #e5e7eb;
}

/* 备注文本:保留编辑时输入的换行 */
.remark-text {
  display: inline-block;
  white-space: pre-wrap;
}
</style>
