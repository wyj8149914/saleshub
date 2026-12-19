<template>
  <a-modal
    :open="open"
    title="编辑发票"
    :width="560"
    :mask-closable="false"
    :confirm-loading="submitting"
    @cancel="handleCancel"
    @ok="handleSubmit"
  >
    <a-form v-if="invoice" layout="vertical" class="edit-form">
      <a-alert
        type="info"
        show-icon
        class="form-tip"
        message="仅可编辑业务属性,发票识别的票面字段不可修改"
      />
      <template v-if="isInputInvoice">
        <a-form-item label="转账方式" required>
          <a-radio-group v-model:value="formState.is_corporate" :disabled="submitting">
            <a-radio :value="InvoiceCorporate.NON_CORPORATE">非对公</a-radio>
            <a-radio :value="InvoiceCorporate.CORPORATE">对公转账</a-radio>
          </a-radio-group>
        </a-form-item>
        <a-form-item label="发票性质" required>
          <a-radio-group v-model:value="formState.invoice_nature" :disabled="submitting">
            <a-radio :value="InvoiceNature.ACTUAL">实开</a-radio>
            <a-radio :value="InvoiceNature.DEDUCTION">进项抵扣</a-radio>
          </a-radio-group>
        </a-form-item>
        <a-form-item label="发票用途" required>
          <a-select
            v-model:value="formState.invoice_purpose"
            placeholder="请选择发票用途"
            :options="purposeOptions"
            :disabled="submitting"
          />
        </a-form-item>
      </template>
      <a-alert
        v-else
        type="info"
        show-icon
        class="form-tip"
        message="销项发票仅可编辑标签,不支持修改性质、用途与转账方式"
      />
      <a-form-item label="发票标签">
        <a-input
          v-model:value="formState.tag"
          placeholder="请输入发票标签,清空后保存即删除标签"
          :maxlength="50"
          :disabled="submitting"
        />
      </a-form-item>
    </a-form>
  </a-modal>
</template>

<script setup lang="ts">
/**
 * 发票编辑弹窗:仅编辑业务属性(转账方式/发票性质/发票用途/标签)
 * - OCR 识别的票面字段(发票号码/金额/买卖方等)不可编辑
 * - 进项发票:转账方式/性质/用途必填保留;销项发票:仅标签可编辑(服务端限制)
 * - 标签清空后保存即删除;操作人自动取当前登录用户
 * - 保存成功后通知父级刷新列表
 */
import { computed, reactive, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import { useAuthStore } from '@/stores/auth';
import { invoiceApi } from '@/api/invoice';
import { INVOICE_PURPOSE_LABELS, InvoiceCorporate, InvoiceDirection, InvoiceNature } from '@/types/invoice';
import type { Invoice } from '@/types/invoice';

interface Props {
  /** 弹窗可见性(v-model:open) */
  open: boolean;
  /** 待编辑的发票行数据,打开时用于回填表单 */
  invoice: Invoice | null;
}

interface Emits {
  (e: 'update:open', value: boolean): void;
  /** 保存成功,通知父级刷新列表 */
  (e: 'success'): void;
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const authStore = useAuthStore();
const submitting = ref(false);

// 表单状态(仅业务属性)
const formState = reactive<{
  is_corporate?: number;
  invoice_nature?: number;
  invoice_purpose?: number;
  tag?: string;
}>({});

/** 是否进项发票(进项可编辑转账方式/性质/用途,销项仅标签) */
const isInputInvoice = computed(() => props.invoice?.invoice_direction !== InvoiceDirection.OUTPUT);

// 发票用途下拉选项
const purposeOptions = Object.entries(INVOICE_PURPOSE_LABELS).map(([value, label]) => ({
  label,
  value: Number(value),
}));

// 弹窗打开时按行数据回填表单
watch(
  () => props.open,
  (open) => {
    if (open && props.invoice) {
      formState.is_corporate = props.invoice.is_corporate ?? InvoiceCorporate.NON_CORPORATE;
      formState.invoice_nature = props.invoice.invoice_nature ?? undefined;
      formState.invoice_purpose = props.invoice.invoice_purpose ?? undefined;
      formState.tag = props.invoice.tag ?? '';
    }
  },
);

/**
 * 保存编辑:校验必填后调接口,成功后关闭并通知刷新
 * 进项提交转账方式/性质/用途/标签;销项仅提交标签(其余字段服务端拒绝)
 */
async function handleSubmit() {
  if (!props.invoice) return;
  if (isInputInvoice.value) {
    if (!formState.is_corporate) {
      message.warning('请选择转账方式');
      return;
    }
    if (!formState.invoice_nature) {
      message.warning('请选择发票性质');
      return;
    }
    if (!formState.invoice_purpose) {
      message.warning('请选择发票用途');
      return;
    }
  }
  const userId = authStore.user?.user_id;
  if (!userId) {
    message.error('用户信息缺失,请重新登录后再试');
    return;
  }
  submitting.value = true;
  try {
    await invoiceApi.update({
      invoice_id: props.invoice.invoice_id,
      ...(isInputInvoice.value
        ? {
            is_corporate: formState.is_corporate,
            invoice_nature: formState.invoice_nature,
            invoice_purpose: formState.invoice_purpose,
          }
        : {}),
      // 空字符串表示清空标签
      tag: formState.tag ?? '',
      user_id: userId,
    });
    message.success('保存成功');
    emit('update:open', false);
    emit('success');
  } catch {
    // 错误已由全局拦截器提示
  } finally {
    submitting.value = false;
  }
}

function handleCancel() {
  emit('update:open', false);
}
</script>

<style scoped lang="scss">
.edit-form {
  .form-tip {
    margin-bottom: 16px;
  }
}
</style>
