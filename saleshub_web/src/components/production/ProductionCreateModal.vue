<template>
  <a-modal
    :open="open"
    title="创建生产订单"
    :confirm-loading="loading"
    :mask-closable="false"
    width="640px"
    ok-text="创建"
    cancel-text="取消"
    @ok="handleSubmit"
    @cancel="emit('update:open', false)"
  >
    <a-form layout="vertical">
      <!-- 销售订单:外部已指定时只读展示 -->
      <a-form-item label="关联销售订单" required>
        <a-select
          v-if="!orderId"
          v-model:value="form.sales_order_id"
          placeholder="选择未完成的销售订单"
          show-search
          :filter-option="filterOption"
          :loading="ordersLoading"
          :options="orderOptions"
        />
        <a-input v-else :value="fixedOrderLabel" disabled />
      </a-form-item>

      <a-row :gutter="12">
        <a-col :span="12">
          <a-form-item label="生产步骤模板">
            <a-select
              v-model:value="form.template_id"
              placeholder="默认模板"
              allow-clear
              :loading="templatesLoading"
              :options="stepTemplateOptions"
            />
          </a-form-item>
        </a-col>
        <a-col :span="12">
          <a-form-item label="检验模板">
            <a-select
              v-model:value="form.inspection_template_id"
              placeholder="默认模板"
              allow-clear
              :loading="templatesLoading"
              :options="inspectionTemplateOptions"
            />
          </a-form-item>
        </a-col>
      </a-row>

      <!-- 产品行 -->
      <a-form-item label="产品清单(可多行)" required>
        <div class="product-rows">
          <div v-for="(row, idx) in form.items" :key="idx" class="product-row">
            <a-select
              class="row-product"
              :value="row.product_id"
              placeholder="选择产品"
              show-search
              :filter-option="filterOption"
              :loading="productsLoading"
              :options="productOptions"
              @change="(v: SelectValue) => handleProductChange(idx, (v as string) ?? '')"
            />
            <a-input-number
              class="row-qty"
              :value="row.quantity"
              :min="1"
              :precision="0"
              placeholder="数量"
              @change="(v: string | number | null) => (row.quantity = (v ?? 1) as number)"
            />
            <a-button type="link" danger size="small" :disabled="form.items.length === 1" @click="removeRow(idx)">
              <DeleteOutlined />
            </a-button>
          </div>
          <a-button type="link" size="small" @click="addRow">
            <PlusOutlined />
            添加产品
          </a-button>
        </div>
      </a-form-item>

      <a-form-item label="备注(可选)">
        <a-textarea v-model:value="form.remark" placeholder="备注" :rows="2" :maxlength="500" />
      </a-form-item>
    </a-form>
  </a-modal>
</template>

<script setup lang="ts">
/**
 * 创建生产订单弹窗
 * 选择销售订单(未指定时从未完成订单中选)、步骤/检验模板(默认选中默认模板,可切换)、
 * 勾选产品行+数量;同一产品在本单不可重复(与其它生产订单的查重由后端兜底)
 */
import { computed, reactive, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import type { SelectValue, DefaultOptionType } from 'ant-design-vue/es/select';
import { PlusOutlined, DeleteOutlined } from '@ant-design/icons-vue';
import { productionApi } from '@/api/production';
import { salesOrderApi } from '@/api/salesOrder';
import { inventoryApi } from '@/api/inventory';
import { OrderStatus } from '@/types/salesOrder';
import type { SalesOrder } from '@/types/salesOrder';
import type { InspectionTemplate, StepTemplate } from '@/types/production';
import { useAuthStore } from '@/stores/auth';

interface Props {
  /** 弹窗可见性(v-model:open) */
  open: boolean;
  /** 已指定的销售订单 ID(从订单详情发起时传入,不可再选) */
  orderId?: string;
}

const props = withDefaults(defineProps<Props>(), {
  orderId: '',
});

interface Emits {
  (e: 'update:open', value: boolean): void;
  (e: 'success'): void;
}

const emit = defineEmits<Emits>();
const authStore = useAuthStore();

const loading = ref(false);
const ordersLoading = ref(false);
const productsLoading = ref(false);
const templatesLoading = ref(false);

const orders = ref<SalesOrder[]>([]);
const products = ref<{ product_id: string; name: string; code: string }[]>([]);
const stepTemplates = ref<StepTemplate[]>([]);
const inspectionTemplates = ref<InspectionTemplate[]>([]);

const form = reactive({
  sales_order_id: '',
  template_id: undefined as string | undefined,
  inspection_template_id: undefined as string | undefined,
  remark: '',
  items: [{ product_id: '', quantity: 1 }],
});

// ============ 下拉选项 ============

/** 未完成订单选项 */
const orderOptions = computed(() =>
  orders.value.map((o) => ({
    label: `${o.order_no} ${o.order_title}(${o.customer_name})`,
    value: o.order_id,
  })),
);

/** 固定订单时展示文案 */
const fixedOrderLabel = computed(() => {
  const order = orders.value.find((o) => o.order_id === props.orderId);
  return order ? `${order.order_no} ${order.order_title}(${order.customer_name})` : props.orderId;
});

const productOptions = computed(() =>
  products.value.map((p) => ({ label: `${p.name} (${p.code})`, value: p.product_id })),
);

/** 模板选项(标注默认) */
const stepTemplateOptions = computed(() =>
  stepTemplates.value.map((t) => ({
    label: t.is_default === 2 ? `${t.template_name}(默认)` : t.template_name,
    value: t.template_id,
  })),
);

const inspectionTemplateOptions = computed(() =>
  inspectionTemplates.value.map((t) => ({
    label: t.is_default === 2 ? `${t.template_name}(默认)` : t.template_name,
    value: t.template_id,
  })),
);

const filterOption = (input: string, option?: DefaultOptionType) =>
  option!.label.toLowerCase().includes(input.toLowerCase());

// ============ 数据加载 ============

const loadOrders = async () => {
  ordersLoading.value = true;
  try {
    const res = await salesOrderApi.list({ pageIndex: 1, pageSize: 1000, order_status: OrderStatus.PENDING });
    orders.value = res.datas.items || [];
  } catch {
    orders.value = [];
  } finally {
    ordersLoading.value = false;
  }
};

const loadProducts = async () => {
  productsLoading.value = true;
  try {
    const res = await inventoryApi.listProducts({ pageIndex: 1, pageSize: 1000 });
    products.value = (res.datas.items || []).map((p) => ({
      product_id: p.product_id,
      name: p.name,
      code: p.code,
    }));
  } catch {
    products.value = [];
  } finally {
    productsLoading.value = false;
  }
};

const loadTemplates = async () => {
  templatesLoading.value = true;
  try {
    const [stepRes, inspRes] = await Promise.all([
      productionApi.listStepTemplates(),
      productionApi.listInspectionTemplates(),
    ]);
    stepTemplates.value = stepRes.datas?.items || [];
    inspectionTemplates.value = inspRes.datas?.items || [];
    // 默认选中默认模板(仍可手动切换;清除后由后端取默认模板兜底)
    form.template_id = stepTemplates.value.find((t) => t.is_default === 2)?.template_id;
    form.inspection_template_id = inspectionTemplates.value.find((t) => t.is_default === 2)?.template_id;
  } catch {
    stepTemplates.value = [];
    inspectionTemplates.value = [];
  } finally {
    templatesLoading.value = false;
  }
};

// ============ 产品行操作 ============

const addRow = () => {
  form.items.push({ product_id: '', quantity: 1 });
};

const removeRow = (idx: number) => {
  form.items.splice(idx, 1);
};

const handleProductChange = (idx: number, value: string) => {
  form.items[idx]!.product_id = value;
};

// ============ 提交 ============

const handleSubmit = async () => {
  if (!authStore.user) return;
  const salesOrderId = props.orderId || form.sales_order_id;
  if (!salesOrderId) {
    message.warning('请选择销售订单');
    return;
  }
  const validItems = form.items.filter((row) => row.product_id);
  if (validItems.length === 0) {
    message.warning('请至少选择一个产品');
    return;
  }
  const productIds = validItems.map((row) => row.product_id);
  if (new Set(productIds).size !== productIds.length) {
    message.warning('产品行存在重复产品');
    return;
  }
  loading.value = true;
  try {
    const res = await productionApi.create({
      user_id: authStore.user.user_id,
      sales_order_id: salesOrderId,
      template_id: form.template_id,
      inspection_template_id: form.inspection_template_id,
      items: validItems.map((row) => ({ product_id: row.product_id, quantity: row.quantity })),
      remark: form.remark || undefined,
    });
    if (res.result === 0) {
      message.success(`生产订单 ${res.datas.production_no} 创建成功`);
      emit('update:open', false);
      emit('success');
    } else {
      message.error(res.msg || '创建失败');
    }
  } catch {
    // 错误已由全局拦截器提示
  } finally {
    loading.value = false;
  }
};

/** 打开时重置并加载基础数据 */
watch(
  () => props.open,
  (open) => {
    if (open) {
      form.sales_order_id = '';
      form.template_id = undefined;
      form.inspection_template_id = undefined;
      form.remark = '';
      form.items = [{ product_id: '', quantity: 1 }];
      loadOrders();
      loadProducts();
      loadTemplates();
    }
  },
);
</script>

<style scoped>
.product-rows {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.product-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.row-product {
  flex: 1;
  min-width: 0;
}

.row-qty {
  width: 110px;
  flex-shrink: 0;
}
</style>
