<template>
  <!-- 出库记录编辑弹窗:仅可修改出库日期、备注 -->
  <a-modal
    :open="visible"
    title="编辑出库记录"
    :confirm-loading="loading"
    :width="520"
    :mask-closable="false"
    @ok="handleSubmit"
    @cancel="handleCancel"
  >
    <a-form layout="horizontal" :label-col="{ span: 5 }" :wrapper-col="{ span: 17 }">
      <a-form-item label="出库单号">
        <span class="cell-code">{{ record?.record_no || '-' }}</span>
      </a-form-item>

      <a-form-item label="零件">
        <span>{{ record ? `${record.item_name || '-'} ${record.spec || ''}` : '-' }}</span>
      </a-form-item>

      <a-form-item label="数量">
        <span>{{ record ? `${record.quantity}${record.item_unit || ''}` : '-' }}</span>
      </a-form-item>

      <a-form-item label="出库日期" required>
        <a-date-picker
          :value="form.date ?? undefined"
          placeholder="请选择出库日期"
          style="width: 100%"
          :format="'YYYY-MM-DD'"
          @update:value="form.date = $event as Dayjs | null"
        />
      </a-form-item>

      <a-form-item label="备注">
        <a-textarea
          v-model:value="form.remark"
          placeholder="请输入备注（可选）"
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
 * EditStockOutModal — 出库记录编辑弹窗
 *
 * 仅允许修改出库日期、备注;零件/规格/数量/仓库不可修改。
 * 传入 record 即为待编辑的出库记录。
 */
import { ref, reactive, watch } from 'vue';
import { message } from 'ant-design-vue';
import dayjs, { type Dayjs } from 'dayjs';
import { inventoryApi } from '@/api/inventory';
import type { StockOutRecord } from '@/types/inventory';

interface Props {
  /** 弹窗显隐,由父组件 v-model:visible 控制 */
  visible: boolean;
  /** 待编辑的出库记录 */
  record: StockOutRecord | null;
}

const props = defineProps<Props>();

interface Emits {
  (e: 'update:visible', value: boolean): void;
  /** 编辑成功后通知父组件刷新列表 */
  (e: 'success'): void;
}

const emit = defineEmits<Emits>();

/** 提交时的 loading,会禁用弹窗确认按钮 */
const loading = ref(false);

/** 表单数据模型 */
const form = reactive({
  date: null as Dayjs | null,
  remark: '',
});

/**
 * 监听弹窗显隐,打开时用 props.record 回填表单,关闭时重置
 */
watch(
  () => props.visible,
  (visible) => {
    if (visible && props.record) {
      form.date = props.record.date ? dayjs(props.record.date) : null;
      form.remark = props.record.remark || '';
    } else if (!visible) {
      form.date = null;
      form.remark = '';
    }
  },
);

/**
 * 提交编辑
 */
async function handleSubmit() {
  if (!props.record) return;
  if (!form.date) {
    message.error('请选择出库日期');
    return;
  }

  loading.value = true;
  try {
    await inventoryApi.updateStockOut({
      record_id: props.record.record_id,
      date: form.date.format('YYYY-MM-DD'),
      remark: form.remark,
    });
    message.success('修改成功');
    emit('success');
    emit('update:visible', false);
  } catch {
    // 业务错误由 request 拦截器统一弹窗
  } finally {
    loading.value = false;
  }
}

/** 取消编辑,关闭弹窗(不保存) */
function handleCancel() {
  emit('update:visible', false);
}
</script>

<style scoped>
.cell-code {
  font-family: 'Courier New', Consolas, monospace;
  font-size: 14px;
  color: #52525b;
  background: #f4f4f5;
  padding: 2px 8px;
  border-radius: 4px;
}
</style>
