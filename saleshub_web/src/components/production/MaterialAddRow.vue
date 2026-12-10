<template>
  <div class="material-add-row">
    <a-select
      class="row-item"
      :value="itemId"
      placeholder="选择零件"
      show-search
      :filter-option="filterOption"
      :loading="itemsLoading"
      :options="itemOptions"
      @change="handleItemChange"
    />
    <a-select
      v-if="needsSpec"
      class="row-spec"
      :value="specId"
      placeholder="规格"
      :options="specOptions"
      @change="(v: SelectValue) => (specId = (v as string) ?? '')"
    />
    <a-input-number v-model:value="quantity" class="row-qty" placeholder="数量" :min="1" :precision="0" />
    <a-button type="primary" size="small" :disabled="!canSubmit" @click="handleSubmit">添加</a-button>
  </div>
</template>

<script setup lang="ts">
/**
 * 材料添加行组件(备料补充零件/包装材料共用)
 * 零件+规格+数量三段选择,零件数据一次性拉取(含规格与库存);
 * 提交时向父级抛出 {item_id, spec_id, quantity}
 */
import { computed, onMounted, ref } from 'vue';
import { message } from 'ant-design-vue';
import type { SelectValue, DefaultOptionType } from 'ant-design-vue/es/select';
import { inventoryApi } from '@/api/inventory';
import type { InventoryItem } from '@/types/inventory';
import { isDefaultSpec } from '@/utils/spec';

interface Emits {
  (e: 'submit', payload: { item_id: string; spec_id: string; quantity: number }): void;
}

const emit = defineEmits<Emits>();

const itemsLoading = ref(false);
/** 全量零件(含规格列表) */
const items = ref<InventoryItem[]>([]);
const itemId = ref('');
const specId = ref('');
const quantity = ref<number>(1);

const itemOptions = computed(() => items.value.map((i) => ({ label: `${i.name} (${i.code})`, value: i.item_id })));

/** 当前选中零件 */
const currentItem = computed(() => items.value.find((i) => i.item_id === itemId.value));

/** 是否需要选规格(非"仅默认规格"零件) */
const needsSpec = computed(() => {
  const specs = currentItem.value?.specs ?? [];
  if (!specs.length) return false;
  return !(specs.length === 1 && isDefaultSpec(specs[0]?.spec));
});

/** 规格选项(展示库存) */
const specOptions = computed(() =>
  (currentItem.value?.specs ?? []).map((s) => ({
    label: `${s.spec || '默认'} (库存:${s.current_stock}${currentItem.value?.unit || ''})`,
    value: s.spec_id,
  })),
);

const canSubmit = computed(() => !!itemId.value && (!needsSpec.value || !!specId.value) && quantity.value >= 1);

/** 零件下拉搜索过滤 */
const filterOption = (input: string, option?: DefaultOptionType) =>
  option!.label.toLowerCase().includes(input.toLowerCase());

/** 加载零件列表(一次性拉全量,本地过滤) */
const loadItems = async () => {
  itemsLoading.value = true;
  try {
    const res = await inventoryApi.listItems({ pageIndex: 1, pageSize: 1000 });
    items.value = res.datas.items || [];
  } catch {
    items.value = [];
  } finally {
    itemsLoading.value = false;
  }
};

/** 零件变更:清空规格;仅默认规格时自动选中 */
const handleItemChange = (value: SelectValue) => {
  itemId.value = (value as string) ?? '';
  specId.value = '';
  const specs = currentItem.value?.specs;
  if (specs?.length === 1 && isDefaultSpec(specs[0]?.spec)) {
    specId.value = specs[0]!.spec_id;
  }
};

/** 提交一行材料 */
const handleSubmit = () => {
  if (!itemId.value) {
    message.warning('请选择零件');
    return;
  }
  if (needsSpec.value && !specId.value) {
    message.warning('请选择规格');
    return;
  }
  if (!quantity.value || quantity.value < 1) {
    message.warning('请输入有效数量');
    return;
  }
  emit('submit', { item_id: itemId.value, spec_id: specId.value, quantity: quantity.value });
  itemId.value = '';
  specId.value = '';
  quantity.value = 1;
};

onMounted(loadItems);
</script>

<style scoped>
.material-add-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.row-item {
  flex: 1;
  min-width: 0;
}

.row-spec {
  width: 200px;
  flex-shrink: 0;
}

.row-qty {
  width: 100px;
  flex-shrink: 0;
}
</style>
