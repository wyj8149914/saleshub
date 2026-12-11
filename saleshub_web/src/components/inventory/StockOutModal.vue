<template>
  <a-modal
    :open="visible"
    title="出库"
    :confirm-loading="loading"
    :mask-closable="false"
    width="1050px"
    ok-text="提交出库"
    cancel-text="取消"
    @ok="handleSubmit"
    @cancel="handleCancel"
  >
    <a-form ref="formRef" :model="form" layout="vertical">
      <a-form-item>
        <a-radio-group v-model:value="mode" button-style="solid">
          <a-radio-button value="item">按零件出库</a-radio-button>
          <a-radio-button value="product">按产品出库</a-radio-button>
        </a-radio-group>
      </a-form-item>

      <!-- 按零件出库：自动分配仓库 -->
      <template v-if="mode === 'item'">
        <div class="batch-header">
          <span class="batch-label">出库明细{{ batchRows.length > 1 ? '（同一批次共用单号）' : '' }}</span>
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

            <a-input-number
              class="row-qty"
              :value="row.totalQuantity"
              placeholder="数量"
              :min="1"
              :precision="0"
              @change="(v: string | number | null) => handleRowQuantityChange(idx, (v ?? 1) as number)"
            />

            <a-button class="row-del" type="link" danger :disabled="batchRows.length === 1" @click="removeRow(idx)">
              <DeleteOutlined />
            </a-button>
          </div>

          <!-- 仓库分配表 -->
          <div v-if="row.spec_id && row.allocations.length > 0" class="allocation-table">
            <a-spin :spinning="row.allocationsLoading">
              <table>
                <thead>
                  <tr>
                    <th>仓库</th>
                    <th>可用库存</th>
                    <th>出库数量</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(alloc, aIdx) in row.allocations" :key="alloc.warehouse_id">
                    <td>{{ alloc.warehouse_name }}</td>
                    <td>{{ alloc.availableStock }}{{ rowUnit(row) }}</td>
                    <td>
                      <a-input-number
                        :value="alloc.quantity"
                        :min="0"
                        :max="alloc.availableStock"
                        :precision="0"
                        size="small"
                        style="width: 80px"
                        @change="(v: string | number | null) => handleAllocationChange(idx, aIdx, (v ?? 0) as number)"
                      />
                    </td>
                  </tr>
                </tbody>
                <tfoot>
                  <tr>
                    <td><strong>合计</strong></td>
                    <td :class="{ 'text-warn': row.totalAvailable < row.totalQuantity }">
                      {{ row.totalAvailable }}{{ rowUnit(row) }}
                    </td>
                    <td :class="{ 'text-warn': getAllocationTotal(row) !== row.totalQuantity }">
                      {{ getAllocationTotal(row) }}{{ rowUnit(row) }}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </a-spin>
            <div v-if="row.totalAvailable < row.totalQuantity" class="stock-warning">
              库存不足，缺少 {{ row.totalQuantity - row.totalAvailable }}{{ rowUnit(row) || '件' }}
            </div>
            <div v-else-if="getAllocationTotal(row) !== row.totalQuantity" class="stock-warning">
              出库数量与分配合计不一致
            </div>
          </div>
        </div>
      </template>

      <!-- 按产品出库 -->
      <template v-else>
        <a-row :gutter="12">
          <a-col :span="12">
            <a-form-item label="产品" name="product_id" :rules="[{ required: true, message: '请选择产品' }]">
              <a-select
                v-model:value="form.product_id"
                placeholder="请选择产品"
                show-search
                :filter-option="filterOption"
                :loading="productsLoading"
                :options="productOptions"
                @change="handleProductChange"
              />
            </a-form-item>
          </a-col>

          <a-col :span="12">
            <a-form-item
              label="出库台数"
              name="quantity"
              :rules="[
                { required: true, message: '请输入台数' },
                { type: 'number', min: 1, message: '台数必须大于0' },
              ]"
            >
              <a-input-number
                v-model:value="form.quantity"
                placeholder="台数"
                :min="1"
                :precision="0"
                style="width: 100%"
                @change="handleProductQuantityChange"
              />
            </a-form-item>
          </a-col>
        </a-row>

        <!-- BOM 零件分配明细(与批量出库一致:展示各仓可用库存,可手动调整出库数量) -->
        <div v-if="productRows.length" class="batch-header">
          <span class="batch-label">零件出库明细（按 {{ form.quantity || 0 }} 台计算，同一批次共用单号）</span>
        </div>

        <div v-for="row in productRows" :key="`${row.item_id}-${row.spec_id}`" class="batch-row-wrapper">
          <div class="batch-row">
            <div class="cell-item">
              <span class="item-name">{{ row.item_name }}</span>
              <span class="item-code">{{ row.item_code }}</span>
            </div>
            <span class="product-meta">{{ row.spec || '默认规格' }}</span>
            <span class="product-meta">× {{ row.quantity_per_product }}{{ row.unit }}</span>
            <span class="product-needed needed-num">需求 {{ row.needed }}{{ row.unit }}</span>
          </div>

          <div v-if="row.allocations.length > 0" class="allocation-table">
            <a-spin :spinning="row.allocationsLoading">
              <table>
                <thead>
                  <tr>
                    <th>仓库</th>
                    <th>可用库存</th>
                    <th>出库数量</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="alloc in row.allocations" :key="alloc.warehouse_id ?? 'unassigned'">
                    <td>{{ alloc.warehouse_name }}</td>
                    <td>{{ alloc.availableStock }}{{ row.unit }}</td>
                    <td>
                      <a-input-number
                        :value="alloc.quantity"
                        :min="0"
                        :max="alloc.availableStock"
                        :precision="0"
                        size="small"
                        style="width: 80px"
                        @change="
                          (v: string | number | null) => handleProductAllocationChange(row, (v ?? 0) as number, alloc)
                        "
                      />
                    </td>
                  </tr>
                </tbody>
                <tfoot>
                  <tr>
                    <td><strong>合计</strong></td>
                    <td :class="{ 'text-warn': row.totalAvailable < row.needed }">
                      {{ row.totalAvailable }}{{ row.unit }}
                    </td>
                    <td :class="{ 'text-warn': getProductAllocationTotal(row) !== row.needed }">
                      {{ getProductAllocationTotal(row) }}{{ row.unit }}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </a-spin>
            <div v-if="row.totalAvailable < row.needed" class="stock-warning">
              库存不足，缺少 {{ row.needed - row.totalAvailable }}{{ row.unit || '件' }}
            </div>
            <div v-else-if="getProductAllocationTotal(row) !== row.needed" class="stock-warning">
              出库数量与需求量不一致
            </div>
          </div>
          <div v-else class="stock-warning">该规格暂无仓库库存与未分配库存</div>
        </div>
      </template>

      <a-row :gutter="12">
        <a-col :span="12">
          <a-form-item label="出库日期" name="date" :rules="[{ required: true, message: '请选择出库日期' }]">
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
 * 出库弹窗组件
 *
 * 支持两种出库模式：
 * 1. 按零件出库：用户选择零件、规格、总数量，系统自动从各仓库分配库存，用户可手动调整
 * 2. 按产品出库：用户选择产品与台数，按 BOM 展开零件明细，展示各仓可用库存并可手动调整，
 *    提交时与按零件出库相同，按「零件+规格+仓库(含未分配)」明细批量出库
 */
import { ref, reactive, computed, watch } from 'vue';
import { message } from 'ant-design-vue';
import { PlusOutlined, DeleteOutlined } from '@ant-design/icons-vue';
import dayjs, { type Dayjs } from 'dayjs';
import type { SelectValue, DefaultOptionType } from 'ant-design-vue/es/select';
import { inventoryApi } from '@/api/inventory';
import type { InventoryItem, Product, ProductItemRelation, ItemTypeNode } from '@/types/inventory';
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
const productsLoading = ref(false);

// 出库模式：item=按零件，product=按产品
const mode = ref<'item' | 'product'>('item');

// 产品列表（产品出库模式用）
const products = ref<Product[]>([]);

// 表单数据
const form = reactive({
  product_id: '', // 产品ID（产品出库模式必填）
  quantity: 1 as number, // 出库台数（产品出库模式用）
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

// ==================== 按零件出库：数据结构 ====================

// 仓库分配项：表示从某个仓库出库的数量
interface WarehouseAllocation {
  warehouse_id: string;
  warehouse_name: string;
  availableStock: number; // 该仓库可用库存
  quantity: number; // 从该仓库出库数量（可编辑）
}

// 批量出库行
interface BatchRow {
  parentTypeId: string | undefined; // 一级类型ID
  childTypeId: string | undefined; // 二级类型ID
  childTypes: ItemTypeNode[]; // 二级类型选项列表
  item_id: string; // 零件ID
  spec_id: string; // 规格ID
  totalQuantity: number; // 用户输入的总出库数量
  allocations: WarehouseAllocation[]; // 各仓库分配明细
  totalAvailable: number; // 所有仓库库存合计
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
    totalQuantity: 1,
    allocations: [],
    totalAvailable: 0,
    allocationsLoading: false,
  };
}

const batchRows = ref<BatchRow[]>([createEmptyRow()]);

// ==================== 按零件出库：工具函数 ====================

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

// 获取当前行的零件列表（用于规格选择）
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

/**
 * 自动分配仓库库存
 * 策略：按库存降序排列，优先从库存多的仓库出库
 */
function autoAllocate(allocations: WarehouseAllocation[], totalQuantity: number) {
  let remaining = totalQuantity;
  for (const alloc of allocations) {
    alloc.quantity = Math.min(alloc.availableStock, remaining);
    remaining -= alloc.quantity;
  }
}

// 计算分配合计
function getAllocationTotal(row: BatchRow): number {
  return row.allocations.reduce((sum, a) => sum + a.quantity, 0);
}

/**
 * 加载规格在各仓库的库存分布
 * 并自动按库存降序分配出库数量
 */
const loadWarehouseAllocations = async (row: BatchRow) => {
  if (!row.spec_id) {
    row.allocations = [];
    row.totalAvailable = 0;
    return;
  }
  row.allocationsLoading = true;
  try {
    const res = await inventoryApi.listSpecWarehouseStock(row.spec_id);
    if (res.result === 0) {
      const data = res.datas || [];
      // 构建仓库分配列表
      row.allocations = data.map((item: SpecWarehouseStock) => ({
        warehouse_id: item.warehouse_id,
        warehouse_name: item.warehouse_name,
        availableStock: item.current_stock,
        quantity: 0,
      }));
      // 计算总库存
      row.totalAvailable = data.reduce((sum: number, item: SpecWarehouseStock) => sum + item.current_stock, 0);
      // 自动分配
      autoAllocate(row.allocations, row.totalQuantity);
    }
  } catch {
    row.allocations = [];
    row.totalAvailable = 0;
  } finally {
    row.allocationsLoading = false;
  }
};

// ==================== 按零件出库：事件处理 ====================

// 一级类型变更：清空下游选择
const handleRowParentTypeChange = (idx: number, value: string | undefined) => {
  const row = batchRows.value[idx];
  if (!row) return;
  row.parentTypeId = value;
  row.childTypeId = undefined;
  row.item_id = '';
  row.spec_id = '';
  row.allocations = [];
  row.totalAvailable = 0;

  if (value) {
    const parent = allTypes.value.find((t) => t.type_id === value);
    row.childTypes = parent?.children || [];
  } else {
    row.childTypes = [];
  }
};

// 二级类型变更：清空下游选择
const handleRowChildTypeChange = (idx: number, value: string | undefined) => {
  const row = batchRows.value[idx];
  if (!row) return;
  row.childTypeId = value;
  row.item_id = '';
  row.spec_id = '';
  row.allocations = [];
  row.totalAvailable = 0;
};

// 零件变更：清空下游选择，自动选择唯一默认规格
const handleRowItemChange = (idx: number, value: string) => {
  const row = batchRows.value[idx];
  if (!row) return;
  row.item_id = value;
  row.spec_id = '';
  row.allocations = [];
  row.totalAvailable = 0;

  const items = getRowItems(row);
  const item = items.find((i) => i.item_id === value);
  // 如果只有一个默认规格（spec 为空），自动选择并加载库存
  if (item?.specs?.length === 1 && isDefaultSpec(item.specs[0]?.spec)) {
    row.spec_id = item.specs[0]!.spec_id;
    loadWarehouseAllocations(row);
  }
};

// 规格变更：加载仓库库存分布
const handleRowSpecChange = (idx: number, value: string) => {
  const row = batchRows.value[idx];
  if (!row) return;
  row.spec_id = value;
  loadWarehouseAllocations(row);
};

// 总数量变更：重新自动分配
const handleRowQuantityChange = (idx: number, value: number) => {
  const row = batchRows.value[idx];
  if (!row) return;
  row.totalQuantity = value;
  if (row.allocations.length > 0) {
    autoAllocate(row.allocations, value);
  }
};

// 手动调整某仓库出库数量
const handleAllocationChange = (rowIdx: number, allocIdx: number, value: number) => {
  const row = batchRows.value[rowIdx];
  if (!row || !row.allocations[allocIdx]) return;
  row.allocations[allocIdx].quantity = value;
};

// 添加行
const addRow = () => {
  batchRows.value.push(createEmptyRow());
};

// 删除行
const removeRow = (idx: number) => {
  batchRows.value.splice(idx, 1);
};

// 下拉框搜索过滤（option 参数签名对齐 antd 的 FilterFunc 类型）
const filterOption = (input: string, option?: DefaultOptionType) =>
  option!.label.toLowerCase().includes(input.toLowerCase());

// 判断是否需要显示规格选择（多规格或非默认规格时显示）
function needsSpec(row: BatchRow) {
  const items = getRowItems(row);
  const item = items.find((i) => i.item_id === row.item_id);
  if (!item?.specs?.length) return false;
  return !(item.specs.length === 1 && isDefaultSpec(item.specs[0]?.spec));
}

// 构建规格选项（显示总库存）
function specOptionsFor(row: BatchRow) {
  const items = getRowItems(row);
  const item = items.find((i) => i.item_id === row.item_id);
  if (!item?.specs) return [];
  return item.specs.map((s) => ({
    label: `${s.spec || '默认'} (库存: ${s.current_stock}${item.unit || ''})`,
    value: s.spec_id,
  }));
}

// 获取当前行零件的单位（用于数量展示）
function rowUnit(row: BatchRow): string {
  const item = getRowItems(row).find((i) => i.item_id === row.item_id);
  return item?.unit || '';
}

// ==================== 按产品出库 ====================

const productOptions = computed(() =>
  products.value.map((p) => ({ label: `${p.name} (${p.code})`, value: p.product_id })),
);

// 产品出库行：BOM 展开后的零件分配行（分配交互与按零件出库一致）
interface ProductRow {
  item_id: string;
  spec_id: string;
  item_name: string;
  item_code: string;
  spec: string;
  unit: string;
  quantity_per_product: number;
  /** 需求数量 = 出库台数 × 单台用量 */
  needed: number;
  allocations: WarehouseAllocation[];
  totalAvailable: number;
  allocationsLoading: boolean;
}

const productRows = ref<ProductRow[]>([]);

// 计算某行分配合计
function getProductAllocationTotal(row: ProductRow): number {
  return row.allocations.reduce((sum, a) => sum + a.quantity, 0);
}

/** 加载某规格的各仓库（含未分配）库存分布，并按需求量自动预分配 */
async function loadProductRowAllocations(row: ProductRow) {
  row.allocationsLoading = true;
  try {
    const res = await inventoryApi.listSpecWarehouseStock(row.spec_id);
    if (res.result === 0) {
      const data = res.datas || [];
      row.allocations = data.map((item: SpecWarehouseStock) => ({
        warehouse_id: item.warehouse_id,
        warehouse_name: item.warehouse_name,
        availableStock: item.current_stock,
        quantity: 0,
      }));
      row.totalAvailable = data.reduce((sum, item) => sum + item.current_stock, 0);
      autoAllocate(row.allocations, row.needed);
    }
  } catch {
    row.allocations = [];
    row.totalAvailable = 0;
  } finally {
    row.allocationsLoading = false;
  }
}

// 产品变更：按 BOM 展开零件行并加载各仓库存分布
const handleProductChange = async (productId: SelectValue) => {
  productRows.value = [];
  if (!productId) return;
  try {
    const res = await inventoryApi.listProductItems(productId as string);
    if (res.result === 0) {
      const bomItems = res.datas.items || [];
      productRows.value = bomItems.map((r: ProductItemRelation) => ({
        item_id: r.item_id,
        spec_id: r.spec_id,
        item_name: r.item_name,
        item_code: r.item_code,
        spec: r.spec,
        unit: r.item_unit || '',
        quantity_per_product: r.quantity_per_product,
        needed: (form.quantity || 0) * r.quantity_per_product,
        allocations: [],
        totalAvailable: 0,
        allocationsLoading: false,
      }));
      await Promise.all(productRows.value.map((row) => loadProductRowAllocations(row)));
    }
  } catch (error) {
    console.error('加载产品零件清单失败:', error);
  }
};

// 台数变更：重算各行需求量并重新自动分配
const handleProductQuantityChange = () => {
  for (const row of productRows.value) {
    row.needed = (form.quantity || 0) * row.quantity_per_product;
    autoAllocate(row.allocations, row.needed);
  }
};

// 手动调整某仓库出库数量
const handleProductAllocationChange = (row: ProductRow, value: number, alloc: WarehouseAllocation) => {
  alloc.quantity = value;
};

// 加载产品列表
const loadProducts = async () => {
  productsLoading.value = true;
  try {
    const res = await inventoryApi.listProducts({ pageIndex: 1, pageSize: 1000 });
    if (res.result === 0) {
      products.value = res.datas.items;
    }
  } catch (error) {
    console.error('加载产品列表失败:', error);
  } finally {
    productsLoading.value = false;
  }
};

// ==================== 校验与提交 ====================

// 校验按零件出库
const validateBatch = (): string | null => {
  const rows = batchRows.value;
  if (rows.length === 0) return '请至少添加一条出库明细';
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row) continue;
    if (!row.item_id) return `第 ${i + 1} 行未选择零件`;
    if (needsSpec(row) && !row.spec_id) return `第 ${i + 1} 行未选择规格`;
    if (!row.totalQuantity || row.totalQuantity < 1) return `第 ${i + 1} 行数量无效`;
    if (row.allocations.length === 0) return `第 ${i + 1} 行无可用库存`;
    const allocTotal = getAllocationTotal(row);
    if (allocTotal !== row.totalQuantity) return `第 ${i + 1} 行出库数量与分配合计不一致`;
    // 检查是否超出库存
    for (const alloc of row.allocations) {
      if (alloc.quantity > alloc.availableStock) {
        return `第 ${i + 1} 行 ${alloc.warehouse_name} 出库数量超出库存`;
      }
    }
  }
  return null;
};

// 提交出库
const handleSubmit = async () => {
  const dateStr = form.date.format('YYYY-MM-DD');

  // 按零件出库
  if (mode.value === 'item') {
    const err = validateBatch();
    if (err) {
      message.warning(err);
      return;
    }
    loading.value = true;
    try {
      // 展开分配为多条记录（每个仓库+零件+规格组合为一条）
      const items = batchRows.value.flatMap((row) =>
        row.allocations
          .filter((a) => a.quantity > 0)
          .map((a) => ({
            warehouse_id: a.warehouse_id ?? undefined,
            item_id: row.item_id,
            spec_id: row.spec_id,
            quantity: a.quantity,
          })),
      );
      const res = await inventoryApi.stockOutBatch({
        items,
        date: dateStr,
        remark: form.remark || undefined,
      });
      if (res.result === 0) {
        message.success('出库成功');
        emit('update:visible', false);
        emit('success');
      } else {
        message.error(res.msg || '出库失败');
      }
    } catch (error) {
      console.error('出库失败:', error);
    } finally {
      loading.value = false;
    }
    return;
  }

  // 按产品出库:校验后与批量出库相同,按「零件+规格+仓库(含未分配)」明细提交
  try {
    await formRef.value?.validate();
  } catch {
    return;
  }
  const productErr = validateProduct();
  if (productErr) {
    message.warning(productErr);
    return;
  }
  loading.value = true;
  try {
    const items = productRows.value.flatMap((row) =>
      row.allocations
        .filter((a) => a.quantity > 0)
        .map((a) => ({
          warehouse_id: a.warehouse_id ?? undefined,
          item_id: row.item_id,
          spec_id: row.spec_id,
          quantity: a.quantity,
        })),
    );
    const res = await inventoryApi.stockOutBatch({
      items,
      date: dateStr,
      remark: form.remark || undefined,
    });
    if (res.result === 0) {
      message.success('出库成功');
      emit('update:visible', false);
      emit('success');
    } else {
      message.error(res.msg || '出库失败');
    }
  } catch (error) {
    console.error('按产品出库失败:', error);
  } finally {
    loading.value = false;
  }
};

// 取消
const handleCancel = () => {
  emit('update:visible', false);
};

// 校验按产品出库:每行分配需覆盖需求量且不超出各仓库存
const validateProduct = (): string | null => {
  if (!form.product_id) return '请选择产品';
  if (!form.quantity || form.quantity < 1) return '台数必须大于0';
  if (productRows.value.length === 0) return '该产品未配置零件';
  for (const row of productRows.value) {
    if (row.allocations.length === 0) return `零件 ${row.item_name} 无可用库存`;
    if (row.totalAvailable < row.needed) {
      return `零件 ${row.item_name} 库存不足，缺少 ${row.needed - row.totalAvailable}${row.unit}`;
    }
    for (const alloc of row.allocations) {
      if (alloc.quantity > alloc.availableStock) {
        return `零件 ${row.item_name} 在 ${alloc.warehouse_name} 出库数量超出库存`;
      }
    }
    if (getProductAllocationTotal(row) !== row.needed) {
      return `零件 ${row.item_name} 出库数量与需求量不一致`;
    }
  }
  return null;
};

// 重置表单
const resetForm = () => {
  mode.value = 'item';
  form.product_id = '';
  form.quantity = 1;
  form.date = dayjs();
  form.remark = '';
  batchRows.value = [createEmptyRow()];
  productRows.value = [];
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
      loadProducts();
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

.row-qty {
  width: 100px;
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

.text-warn {
  color: #dc2626;
  font-weight: 600;
}

.bom-block {
  margin-bottom: 16px;
}

.bom-title {
  font-size: 13px;
  font-weight: 500;
  color: #52525b;
  margin-bottom: 8px;
}

.cell-item {
  display: flex;
  flex-direction: column;
  line-height: 1.35;
}

.item-name {
  font-weight: 500;
  color: #18181b;
}

.item-code {
  font-size: 12px;
  color: #a1a1aa;
}

.cell-muted {
  color: #a1a1aa;
}

.needed-num {
  font-weight: 600;
  color: #dc2626;
  font-variant-numeric: tabular-nums;
}
</style>
