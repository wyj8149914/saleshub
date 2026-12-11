<template>
  <a-modal
    :open="open"
    title="编辑生产订单"
    :confirm-loading="loading"
    :mask-closable="false"
    width="640px"
    ok-text="保存"
    cancel-text="取消"
    @ok="handleSubmit"
    @cancel="emit('update:open', false)"
  >
    <a-spin :spinning="detailLoading">
      <!-- 关联订单/模板只读展示(创建后不可变更) -->
      <a-descriptions :column="1" size="small" bordered class="readonly-info">
        <a-descriptions-item label="关联销售订单">{{ detail?.sales_order_no || '-' }}</a-descriptions-item>
        <a-descriptions-item label="生产单号">{{ detail?.production_no || '-' }}</a-descriptions-item>
      </a-descriptions>

      <a-form layout="vertical">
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
    </a-spin>
  </a-modal>
</template>

<script setup lang="ts">
/**
 * 编辑生产订单弹窗(仅 admin;仅待生产状态可编辑)
 * 打开时拉取订单详情回填产品行与备注;产品行整体替换,可增删行/改数量;
 * 关联销售订单与步骤/检验模板创建后不可变更,仅只读展示
 */
import { computed, reactive, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import type { SelectValue, DefaultOptionType } from 'ant-design-vue/es/select';
import { PlusOutlined, DeleteOutlined } from '@ant-design/icons-vue';
import { productionApi } from '@/api/production';
import { inventoryApi } from '@/api/inventory';
import { useAuthStore } from '@/stores/auth';

interface Props {
  /** 弹窗可见性(v-model:open) */
  open: boolean;
  /** 目标生产订单 ID */
  productionId: string;
}

interface Emits {
  (e: 'update:open', value: boolean): void;
  (e: 'success'): void;
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();
const authStore = useAuthStore();

const detailLoading = ref(false);
const loading = ref(false);
const productsLoading = ref(false);

const detail = ref<{ production_no: string; sales_order_no: string; remark: string | null } | null>(null);
const products = ref<{ product_id: string; name: string; code: string }[]>([]);

const form = reactive({
  remark: '',
  items: [{ product_id: '', quantity: 1 }],
});

const productOptions = computed(() =>
  products.value.map((p) => ({ label: `${p.name} (${p.code})`, value: p.product_id })),
);

const filterOption = (input: string, option?: DefaultOptionType) =>
  option!.label.toLowerCase().includes(input.toLowerCase());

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
    const res = await productionApi.updateProduction({
      user_id: authStore.user.user_id,
      production_id: props.productionId,
      items: validItems.map((row) => ({ product_id: row.product_id, quantity: row.quantity })),
      remark: form.remark,
    });
    if (res.result === 0) {
      message.success('保存成功');
      emit('update:open', false);
      emit('success');
    } else {
      message.error(res.msg || '保存失败');
    }
  } catch {
    // 错误已由全局拦截器提示
  } finally {
    loading.value = false;
  }
};

/** 打开时拉取订单详情回填产品行与备注 */
const loadDetail = async () => {
  if (!props.productionId) return;
  detailLoading.value = true;
  try {
    const res = await productionApi.detail(props.productionId);
    detail.value = res.datas;
    const items = res.datas?.items ?? [];
    form.items = items.map((item) => ({
      product_id: item.product_id,
      quantity: item.quantity,
    }));
    if (form.items.length === 0) {
      form.items = [{ product_id: '', quantity: 1 }];
    }
    form.remark = res.datas?.remark ?? '';
  } catch {
    detail.value = null;
  } finally {
    detailLoading.value = false;
  }
};

watch(
  () => props.open,
  (open) => {
    if (open) {
      detail.value = null;
      form.remark = '';
      form.items = [{ product_id: '', quantity: 1 }];
      loadDetail();
      loadProducts();
    }
  },
);
</script>

<style scoped>
.readonly-info {
  margin-bottom: 16px;
}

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
