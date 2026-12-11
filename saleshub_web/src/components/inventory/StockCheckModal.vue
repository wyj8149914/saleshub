<template>
  <a-modal
    :open="visible"
    title="盘点"
    :confirm-loading="loading"
    :mask-closable="false"
    width="1050px"
    ok-text="提交盘点"
    cancel-text="取消"
    @ok="handleSubmit"
    @cancel="handleCancel"
  >
    <a-form ref="formRef" :model="form" layout="vertical">
      <div class="batch-header">
        <span class="batch-label">盘点明细{{ batchRows.length > 1 ? '（同一批次共用单号）' : '' }}</span>
        <a-button type="link" size="small" @click="addRow">
          <PlusOutlined />
          添加一行
        </a-button>
      </div>

      <div v-for="(row, idx) in batchRows" :key="idx" class="batch-row-wrapper">
        <div class="batch-row">
          <a-select
            class="row-type"
            :value="row.parentTypeId"
            placeholder="一级类型"
            allow-clear
            :loading="typesLoading"
            @change="(v: SelectValue) => handleRowParentTypeChange(idx, v as string | undefined)"
          >
            <a-select-option v-for="t in parentTypes" :key="t.type_id" :value="t.type_id">
              {{ t.type_name }}
            </a-select-option>
          </a-select>

          <a-select
            class="row-type"
            :value="row.childTypeId"
            placeholder="二级类型"
            allow-clear
            :loading="typesLoading"
            @change="(v: SelectValue) => handleRowChildTypeChange(idx, v as string | undefined)"
          >
            <a-select-option v-for="t in row.childTypes" :key="t.type_id" :value="t.type_id">
              {{ t.type_name }}
            </a-select-option>
          </a-select>

          <a-select
            class="row-item"
            :value="row.item_id"
            placeholder="选择零件"
            show-search
            :filter-option="filterOption"
            :loading="itemsLoading"
            :options="getFilteredItemOptions(row)"
            @change="(v: SelectValue) => handleRowItemChange(idx, v as string)"
          />

          <a-select
            v-if="needsSpec(row)"
            class="row-spec"
            :value="row.spec_id"
            placeholder="规格"
            :options="specOptionsFor(row)"
            @change="(v: SelectValue) => handleRowSpecChange(idx, v as string)"
          />

          <a-button class="row-del" type="link" danger :disabled="batchRows.length === 1" @click="removeRow(idx)">
            <DeleteOutlined />
          </a-button>
        </div>

        <!-- 仓库库存分布表:逐仓录入实际库存 -->
        <div v-if="row.spec_id && row.allocations.length > 0" class="allocation-table">
          <a-spin :spinning="row.allocationsLoading">
            <table>
              <thead>
                <tr>
                  <th>仓库</th>
                  <th>当前库存</th>
                  <th>实际库存</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(alloc, aIdx) in row.allocations" :key="alloc.warehouse_id ?? 'unassigned'">
                  <td>{{ alloc.warehouse_name }}</td>
                  <td>{{ alloc.currentStock }}{{ rowUnit(row) }}</td>
                  <td>
                    <a-input-number
                      :value="alloc.afterStock"
                      :min="0"
                      :precision="0"
                      size="small"
                      style="width: 80px"
                      @change="
                        (v: string | number | null) => handleAllocationChange(idx, aIdx, (v ?? 0) as number)
                      "
                    />
                  </td>
                </tr>
              </tbody>
              <tfoot>
                <tr>
                  <td><strong>合计（总库存）</strong></td>
                  <td>{{ getCurrentTotal(row) }}{{ rowUnit(row) }}</td>
                  <td
                    :class="{
                      'text-plus': getAfterTotal(row) > getCurrentTotal(row),
                      'text-minus': getAfterTotal(row) < getCurrentTotal(row),
                    }"
                  >
                    {{ getAfterTotal(row) }}{{ rowUnit(row) }}
                  </td>
                </tr>
              </tfoot>
            </table>
          </a-spin>
        </div>
        <div v-else-if="row.spec_id" class="stock-warning">该规格暂无仓库库存与未分配库存，无法盘点</div>
      </div>

      <a-row :gutter="12">
        <a-col :span="12">
          <a-form-item label="盘点日期" name="date" :rules="[{ required: true, message: '请选择盘点日期' }]">
            <a-date-picker
              v-model:value="form.date"
              placeholder="请选择日期"
              style="width: 100%"
              :format="'YYYY-MM-DD'"
            />
          </a-form-item>
        </a-col>
      </a-row>

      <a-form-item label="备注" name="remark">
        <a-textarea
          v-model:value="form.remark"
          placeholder="请输入备注（可选，本批次共用）"
          :rows="3"
          :maxlength="500"
          show-count
        />
      </a-form-item>
    </a-form>
  </a-modal>
</template>

<script setup lang="ts">
/**
 * 盘点弹窗组件
 *
 * 参考出库交互:选择零件规格后展示该规格在各仓库(含未分配)的库存分布,
 * 逐仓库录入实际库存;提交时按「零件+规格+仓库」明细批量盘点,参数结构与出库一致
 */
import { ref, reactive, watch } from 'vue';
import { message } from 'ant-design-vue';
import { PlusOutlined, DeleteOutlined } from '@ant-design/icons-vue';
import dayjs, { type Dayjs } from 'dayjs';
import type { SelectValue, DefaultOptionType } from 'ant-design-vue/es/select';
import { inventoryApi } from '@/api/inventory';
import type { InventoryItem, ItemTypeNode } from '@/types/inventory';
import type { SpecWarehouseStock } from '@/types/warehouse';
import { isDefaultSpec } from '@/utils/spec';

interface Props {
  visible: boolean;
}
const props = defineProps<Props>();

interface Emits {
  (e: 'update:visible', value: boolean): void;
  (e: 'success'): void;
}
const emit = defineEmits<Emits>();

// ==================== 公共状态 ====================
const formRef = ref();
const loading = ref(false);

const form = reactive({
  date: dayjs() as Dayjs,
  remark: '',
});

// ==================== 零件类型数据 ====================
const typesLoading = ref(false);
const allTypes = ref<ItemTypeNode[]>([]);
const parentTypes = ref<ItemTypeNode[]>([]);
const itemsLoading = ref(false);
const allItems = ref<InventoryItem[]>([]);

// 加载零件类型列表
const loadTypes = async () => {
  typesLoading.value = true;
  try {
    const res = await inventoryApi.listItemTypes();
    allTypes.value = (res.datas || res) as ItemTypeNode[];
    parentTypes.value = allTypes.value;
  } catch {
    // 错误由拦截器处理
  } finally {
    typesLoading.value = false;
  }
};

// 加载所有零件
const loadAllItems = async () => {
  itemsLoading.value = true;
  try {
    const res = await inventoryApi.listItems({ pageIndex: 1, pageSize: 1000 });
    allItems.value = res.datas.items || [];
  } catch {
    allItems.value = [];
  } finally {
    itemsLoading.value = false;
  }
};

// ==================== 数据结构 ====================

// 仓库盘点项:某个仓库(或未分配库存)的盘点数据
interface WarehouseCheck {
  warehouse_id: string | null; // null 表示未分配仓库
  warehouse_name: string;
  currentStock: number; // 盘点前库存
  afterStock: number; // 实际库存(可编辑,默认=当前库存)
}

// 盘点行
interface BatchRow {
  parentTypeId: string | undefined; // 一级类型ID
  childTypeId: string | undefined; // 二级类型ID
  childTypes: ItemTypeNode[]; // 二级类型选项列表
  item_id: string; // 零件ID
  spec_id: string; // 规格ID
  allocations: WarehouseCheck[]; // 各仓库(含未分配)库存分布
  allocationsLoading: boolean; // 加载中状态
}

// 创建空行
function createEmptyRow(): BatchRow {
  return {
    parentTypeId: undefined,
    childTypeId: undefined,
    childTypes: [],
    item_id: '',
    spec_id: '',
    allocations: [],
    allocationsLoading: false,
  };
}

const batchRows = ref<BatchRow[]>([createEmptyRow()]);

// ==================== 工具函数 ====================

// 根据类型筛选零件选项
const getFilteredItemOptions = (row: BatchRow) => {
  const typeId = row.childTypeId || row.parentTypeId;
  let items = allItems.value;
  if (typeId) {
    items = items.filter((item) => {
      if (item.type_id === typeId) return true;
      const parent = allTypes.value.find((t) => t.type_id === typeId);
      if (parent?.children?.some((c) => c.type_id === item.type_id)) return true;
      return false;
    });
  }
  return items.map((i) => ({ label: `${i.name} (${i.code})`, value: i.item_id }));
};

// 获取当前行的零件列表(用于规格选择)
const getRowItems = (row: BatchRow) => {
  const typeId = row.childTypeId || row.parentTypeId;
  let items = allItems.value;
  if (typeId) {
    items = items.filter((item) => {
      if (item.type_id === typeId) return true;
      const parent = allTypes.value.find((t) => t.type_id === typeId);
      if (parent?.children?.some((c) => c.type_id === item.type_id)) return true;
      return false;
    });
  }
  return items;
};

// 合计:盘点前总库存
function getCurrentTotal(row: BatchRow): number {
  return row.allocations.reduce((sum, a) => sum + a.currentStock, 0);
}

// 合计:盘点后总库存
function getAfterTotal(row: BatchRow): number {
  return row.allocations.reduce((sum, a) => sum + a.afterStock, 0);
}

/**
 * 加载规格在各仓库(含未分配)的库存分布
 * 实际库存默认取当前库存(账实相符)
 */
const loadWarehouseChecks = async (row: BatchRow) => {
  if (!row.spec_id) {
    row.allocations = [];
    return;
  }
  row.allocationsLoading = true;
  try {
    const res = await inventoryApi.listSpecWarehouseStock(row.spec_id);
    if (res.result === 0) {
      const data = res.datas || [];
      row.allocations = data.map((item: SpecWarehouseStock) => ({
        warehouse_id: item.warehouse_id,
        warehouse_name: item.warehouse_name,
        currentStock: item.current_stock,
        afterStock: item.current_stock,
      }));
    }
  } catch {
    row.allocations = [];
  } finally {
    row.allocationsLoading = false;
  }
};

// ==================== 事件处理 ====================

// 一级类型变更:清空下游选择
const handleRowParentTypeChange = (idx: number, value: string | undefined) => {
  const row = batchRows.value[idx];
  if (!row) return;
  row.parentTypeId = value;
  row.childTypeId = undefined;
  row.item_id = '';
  row.spec_id = '';
  row.allocations = [];

  if (value) {
    const parent = allTypes.value.find((t) => t.type_id === value);
    row.childTypes = parent?.children || [];
  } else {
    row.childTypes = [];
  }
};

// 二级类型变更:清空下游选择
const handleRowChildTypeChange = (idx: number, value: string | undefined) => {
  const row = batchRows.value[idx];
  if (!row) return;
  row.childTypeId = value;
  row.item_id = '';
  row.spec_id = '';
  row.allocations = [];
};

// 零件变更:清空下游选择,唯一默认规格时自动选择并加载库存分布
const handleRowItemChange = (idx: number, value: string) => {
  const row = batchRows.value[idx];
  if (!row) return;
  row.item_id = value;
  row.spec_id = '';
  row.allocations = [];

  const items = getRowItems(row);
  const item = items.find((i) => i.item_id === value);
  if (item?.specs?.length === 1 && isDefaultSpec(item.specs[0]?.spec)) {
    row.spec_id = item.specs[0]!.spec_id;
    loadWarehouseChecks(row);
  }
};

// 规格变更:加载仓库库存分布
const handleRowSpecChange = (idx: number, value: string) => {
  const row = batchRows.value[idx];
  if (!row) return;
  row.spec_id = value;
  loadWarehouseChecks(row);
};

// 录入某仓库实际库存
const handleAllocationChange = (rowIdx: number, allocIdx: number, value: number) => {
  const row = batchRows.value[rowIdx];
  if (!row || !row.allocations[allocIdx]) return;
  row.allocations[allocIdx].afterStock = value;
};

// 添加行
const addRow = () => {
  batchRows.value.push(createEmptyRow());
};

// 删除行
const removeRow = (idx: number) => {
  batchRows.value.splice(idx, 1);
};

// 下拉框搜索过滤(option 参数签名对齐 antd 的 FilterFunc 类型)
const filterOption = (input: string, option?: DefaultOptionType) =>
  option!.label.toLowerCase().includes(input.toLowerCase());

// 判断是否需要显示规格选择(多规格或非默认规格时显示)
function needsSpec(row: BatchRow) {
  const items = getRowItems(row);
  const item = items.find((i) => i.item_id === row.item_id);
  if (!item?.specs?.length) return false;
  return !(item.specs.length === 1 && isDefaultSpec(item.specs[0]?.spec));
}

// 构建规格选项(显示总库存)
function specOptionsFor(row: BatchRow) {
  const items = getRowItems(row);
  const item = items.find((i) => i.item_id === row.item_id);
  if (!item?.specs) return [];
  return item.specs.map((s) => ({
    label: `${s.spec || '默认'} (总库存: ${s.current_stock}${item.unit || ''})`,
    value: s.spec_id,
  }));
}

// 获取当前行零件的单位(用于库存展示)
function rowUnit(row: BatchRow): string {
  const item = getRowItems(row).find((i) => i.item_id === row.item_id);
  return item?.unit || '';
}

// ==================== 校验与提交 ====================

// 校验盘点明细
const validateBatch = (): string | null => {
  const rows = batchRows.value;
  if (rows.length === 0) return '请至少添加一条盘点明细';
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row) continue;
    if (!row.item_id) return `第 ${i + 1} 行未选择零件`;
    if (needsSpec(row) && !row.spec_id) return `第 ${i + 1} 行未选择规格`;
    if (row.allocations.length === 0) return `第 ${i + 1} 行该规格暂无库存分布,无法盘点`;
    for (const alloc of row.allocations) {
      if (alloc.afterStock == null || alloc.afterStock < 0) {
        return `第 ${i + 1} 行 ${alloc.warehouse_name} 实际库存无效`;
      }
    }
  }
  return null;
};

// 提交盘点
const handleSubmit = async () => {
  try {
    await formRef.value?.validate();
  } catch {
    return;
  }
  const err = validateBatch();
  if (err) {
    message.warning(err);
    return;
  }
  loading.value = true;
  try {
    // 展开为「零件+规格+仓库(含未分配)」明细,与出库参数结构一致
    const items = batchRows.value.flatMap((row) =>
      row.allocations.map((a) => ({
        warehouse_id: a.warehouse_id ?? undefined,
        item_id: row.item_id,
        spec_id: row.spec_id,
        after_stock: a.afterStock,
      })),
    );
    const res = await inventoryApi.stockCheckBatch({
      items,
      date: form.date.format('YYYY-MM-DD'),
      remark: form.remark || undefined,
    });
    if (res.result === 0) {
      message.success('盘点成功');
      emit('update:visible', false);
      emit('success');
    } else {
      message.error(res.msg || '盘点失败');
    }
  } catch (error) {
    console.error('盘点失败:', error);
  } finally {
    loading.value = false;
  }
};

// 取消
const handleCancel = () => {
  emit('update:visible', false);
};

// 重置表单
const resetForm = () => {
  form.date = dayjs();
  form.remark = '';
  batchRows.value = [createEmptyRow()];
  allItems.value = [];
  formRef.value?.clearValidate();
};

// 弹窗打开时初始化
watch(
  () => props.visible,
  (val) => {
    if (val) {
      resetForm();
      loadTypes();
      loadAllItems();
    }
  },
);
</script>

<style scoped>
.batch-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.batch-label {
  font-size: 14px;
  font-weight: 500;
  color: #52525b;
}

.batch-row-wrapper {
  margin-bottom: 12px;
}

.batch-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.row-type {
  width: 130px;
  flex-shrink: 0;
}

.row-item {
  flex: 1;
  min-width: 0;
}

.row-spec {
  width: 180px;
  flex-shrink: 0;
}

.row-del {
  flex-shrink: 0;
  padding: 0 8px;
}

.allocation-table {
  margin-top: 8px;
  margin-left: 0;
}

.allocation-table table {
  width: auto;
  min-width: 360px;
  border-collapse: collapse;
  font-size: 13px;
}

.allocation-table th,
.allocation-table td {
  padding: 6px 12px;
  border: 1px solid #e5e7eb;
  text-align: left;
}

.allocation-table th {
  background: #f9fafb;
  font-weight: 500;
  color: #374151;
}

.allocation-table tfoot td {
  background: #f9fafb;
}

.stock-warning {
  margin-top: 4px;
  font-size: 12px;
  color: #dc2626;
}

.text-plus {
  color: #16a34a;
  font-weight: 600;
}

.text-minus {
  color: #dc2626;
  font-weight: 600;
}
</style>
