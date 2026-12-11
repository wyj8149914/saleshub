<template>
  <a-modal
    :open="open"
    :title="detail ? `生产订单出库 - ${detail.production_no}` : '生产订单出库'"
    :confirm-loading="loading"
    :mask-closable="false"
    width="720px"
    ok-text="确认出库"
    cancel-text="取消"
    @ok="handleSubmit"
    @cancel="emit('update:open', false)"
  >
    <a-spin :spinning="detailLoading">
      <template v-if="detail">
        <a-alert
          class="out-tip"
          :message="`关联销售订单 ${detail.sales_order_no},按 BOM 展开零件明细,可调整各仓库出库数量`"
          type="info"
          show-icon
        />

        <a-form layout="vertical">
          <a-form-item label="出库日期">
            <a-date-picker
              v-model:value="form.date"
              style="width: 100%"
              format="YYYY-MM-DD"
              value-format="YYYY-MM-DD"
            />
          </a-form-item>
        </a-form>

        <!-- 零件分配明细(与批量出库一致:展示各仓可用库存,可手动调整出库数量) -->
        <div v-for="row in rows" :key="`${row.item_id}-${row.spec_id}`" class="batch-row-wrapper">
          <div class="batch-row">
            <div class="cell-item">
              <span class="item-name">{{ row.item_name }}</span>
              <span class="item-code">{{ row.item_code }}</span>
            </div>
            <span class="row-meta">{{ row.spec || '默认规格' }}</span>
            <span class="row-needed needed-num">需求 {{ row.needed }}{{ row.unit }}</span>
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
                        @change="(v: string | number | null) => handleAllocationChange(row, alloc, (v ?? 0) as number)"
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
                    <td :class="{ 'text-warn': getAllocationTotal(row) !== row.needed }">
                      {{ getAllocationTotal(row) }}{{ row.unit }}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </a-spin>
            <div v-if="row.totalAvailable < row.needed" class="stock-warning">
              库存不足，缺少 {{ row.needed - row.totalAvailable }}{{ row.unit || '件' }}
            </div>
            <div v-else-if="getAllocationTotal(row) !== row.needed" class="stock-warning">
              出库数量与需求量不一致
            </div>
          </div>
          <div v-else class="stock-warning">该规格暂无仓库库存与未分配库存</div>
        </div>
      </template>
    </a-spin>
  </a-modal>
</template>

<script setup lang="ts">
/**
 * 生产订单出库弹窗
 * 打开时按 production_id 拉取订单详情,按 BOM 展开零件明细,
 * 并把备料补充零件与包装材料并入需求量(出库口径:全部物料一次性出库);
 * 每个零件展示各仓库(含未分配)可用库存并按需求量自动预分配,可手动调整;
 * 提交与批量出库一致:「零件+规格+仓库」明细调 /production/stockOut,成功后订单变为已出库
 */
import { ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import dayjs from 'dayjs';
import { inventoryApi } from '@/api/inventory';
import { productionApi } from '@/api/production';
import { useAuthStore } from '@/stores/auth';
import type { SpecWarehouseStock } from '@/types/warehouse';
import type { BomRow, ProductionDetail } from '@/types/production';

/** 仓库分配项:从某个仓库(或未分配)出库的数量 */
interface WarehouseAllocation {
  warehouse_id: string | null;
  warehouse_name: string;
  availableStock: number;
  quantity: number;
}

/** 出库零件行:BOM 展开后的零件分配行 */
interface OutRow {
  item_id: string;
  spec_id: string;
  item_name: string;
  item_code: string;
  spec: string;
  unit: string;
  /** 需求数量(BOM 需求总量) */
  needed: number;
  allocations: WarehouseAllocation[];
  totalAvailable: number;
  allocationsLoading: boolean;
}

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
const detail = ref<ProductionDetail | null>(null);
const rows = ref<OutRow[]>([]);

const form = ref<{ date: string }>({ date: dayjs().format('YYYY-MM-DD') });

// 计算某行分配合计
function getAllocationTotal(row: OutRow): number {
  return row.allocations.reduce((sum, a) => sum + a.quantity, 0);
}

/**
 * 自动分配仓库库存:按返回顺序依次占用各仓可用库存直至满足需求量
 */
function autoAllocate(row: OutRow) {
  let remaining = row.needed;
  for (const alloc of row.allocations) {
    alloc.quantity = Math.min(alloc.availableStock, Math.max(remaining, 0));
    remaining -= alloc.quantity;
  }
}

/** 加载某规格的各仓库(含未分配)库存分布并自动预分配 */
async function loadRowAllocations(row: OutRow) {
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
      autoAllocate(row);
    }
  } catch {
    row.allocations = [];
    row.totalAvailable = 0;
  } finally {
    row.allocationsLoading = false;
  }
}

// 手动调整某仓库出库数量
const handleAllocationChange = (row: OutRow, alloc: WarehouseAllocation, value: number) => {
  alloc.quantity = value;
};

// 校验:每行分配需覆盖需求量且不超出各仓库存
const validate = (): string | null => {
  if (rows.value.length === 0) return '该订单未配置 BOM 零件,无出库明细';
  for (const row of rows.value) {
    if (row.allocations.length === 0) return `零件 ${row.item_name} 无可用库存`;
    if (row.totalAvailable < row.needed) {
      return `零件 ${row.item_name} 库存不足，缺少 ${row.needed - row.totalAvailable}${row.unit}`;
    }
    for (const alloc of row.allocations) {
      if (alloc.quantity > alloc.availableStock) {
        return `零件 ${row.item_name} 在 ${alloc.warehouse_name} 出库数量超出库存`;
      }
    }
    if (getAllocationTotal(row) !== row.needed) {
      return `零件 ${row.item_name} 出库数量与需求量不一致`;
    }
  }
  return null;
};

// 提交出库
const handleSubmit = async () => {
  if (!authStore.user) return;
  const err = validate();
  if (err) {
    message.warning(err);
    return;
  }
  loading.value = true;
  try {
    const items = rows.value.flatMap((row) =>
      row.allocations
        .filter((a) => a.quantity > 0)
        .map((a) => ({
          item_id: row.item_id,
          spec_id: row.spec_id,
          quantity: a.quantity,
          warehouse_id: a.warehouse_id ?? undefined,
        })),
    );
    const res = await productionApi.stockOutOrder({
      user_id: authStore.user.user_id,
      production_id: props.productionId,
      date: form.value.date,
      items,
    });
    if (res.result === 0) {
      message.success('出库成功');
      emit('update:open', false);
      emit('success');
    } else {
      message.error(res.msg || '出库失败');
    }
  } catch {
    // 失败已由全局拦截器提示
  } finally {
    loading.value = false;
  }
};

// 打开时拉取订单详情并构建零件分配行
// 需求量口径与原备料出库一致:BOM 需求 + 各备料步骤补充零件(同零件+规格合并)
const loadDetail = async () => {
  if (!props.productionId) return;
  detailLoading.value = true;
  rows.value = [];
  try {
    const res = await productionApi.detail(props.productionId);
    detail.value = res.datas;
    const bomRows: BomRow[] = res.datas?.bom_items ?? [];
    const rowMap = new Map<string, OutRow>();
    for (const r of bomRows) {
      const row: OutRow = {
        item_id: r.item_id,
        spec_id: r.spec_id,
        item_name: r.item_name,
        item_code: r.item_code,
        spec: r.spec,
        unit: r.unit ?? '',
        needed: r.quantity_total,
        allocations: [],
        totalAvailable: 0,
        allocationsLoading: false,
      };
      rowMap.set(`${r.item_id}||${r.spec_id}`, row);
      rows.value.push(row);
    }
    // 备料补充零件与包装材料并入需求量(无对应 BOM 行时单独成行)
    for (const m of [...(res.datas?.step_materials ?? []), ...(res.datas?.package_materials ?? [])]) {
      const key = `${m.item_id}||${m.spec_id}`;
      const exist = rowMap.get(key);
      if (exist) {
        exist.needed += m.quantity;
      } else {
        const row: OutRow = {
          item_id: m.item_id,
          spec_id: m.spec_id,
          item_name: m.item_name ?? '',
          item_code: '',
          spec: m.spec ?? '',
          unit: m.unit ?? '',
          needed: m.quantity,
          allocations: [],
          totalAvailable: 0,
          allocationsLoading: false,
        };
        rowMap.set(key, row);
        rows.value.push(row);
      }
    }
    await Promise.all(rows.value.map((row) => loadRowAllocations(row)));
  } catch {
    detail.value = null;
  } finally {
    detailLoading.value = false;
  }
};

watch(
  () => props.open,
  (val) => {
    if (val) {
      detail.value = null;
      rows.value = [];
      form.value = { date: dayjs().format('YYYY-MM-DD') };
      loadDetail();
    }
  },
);
</script>

<style scoped>
.out-tip {
  margin-bottom: 16px;
}

.batch-row-wrapper {
  margin-bottom: 12px;
}

.batch-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.cell-item {
  display: flex;
  flex-direction: column;
  line-height: 1.35;
  flex: 1;
  min-width: 0;
}

.item-name {
  font-weight: 500;
  color: #18181b;
}

.item-code {
  font-size: 12px;
  color: #a1a1aa;
}

.row-meta {
  font-size: 13px;
  color: #52525b;
  flex-shrink: 0;
}

.row-needed {
  flex-shrink: 0;
}

.allocation-table {
  margin-top: 8px;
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

.needed-num {
  font-weight: 600;
  color: #dc2626;
  font-variant-numeric: tabular-nums;
}
</style>
