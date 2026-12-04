<template>
  <a-modal
    :open="open"
    :title="isEdit ? '修改客户' : '新建客户'"
    :confirm-loading="loading"
    :mask-closable="false"
    width="560px"
    ok-text="提交"
    cancel-text="取消"
    @ok="handleSubmit"
    @cancel="handleCancel"
  >
    <a-form ref="formRef" :model="form" layout="vertical">
      <a-form-item
        label="客户名称"
        name="customer_name"
        :rules="[
          { required: true, message: '请输入客户名称' },
          { max: 100, message: '客户名称最长100字符' },
        ]"
      >
        <a-input v-model:value="form.customer_name" placeholder="请输入客户名称" />
      </a-form-item>

      <a-row :gutter="16">
        <a-col :span="12">
          <a-form-item
            label="联系人"
            name="contact_name"
            :rules="[
              { required: true, message: '请输入联系人' },
              { max: 50, message: '联系人最长50字符' },
            ]"
          >
            <a-input v-model:value="form.contact_name" placeholder="请输入联系人" />
          </a-form-item>
        </a-col>
        <a-col :span="12">
          <a-form-item
            label="联系方式"
            name="contact_phone"
            :rules="[
              { required: true, message: '请输入联系方式' },
              { max: 20, message: '联系方式最长20字符' },
            ]"
          >
            <a-input v-model:value="form.contact_phone" placeholder="请输入联系方式" />
          </a-form-item>
        </a-col>
      </a-row>

      <a-form-item label="客户地址" name="address" :rules="[{ max: 255, message: '客户地址最长255字符' }]">
        <a-input v-model:value="form.address" placeholder="请输入客户地址(可选,报价单PDF展示用)" />
      </a-form-item>

      <a-form-item label="备注" name="remark" :rules="[{ max: 500, message: '备注最长500字符' }]">
        <a-textarea v-model:value="form.remark" placeholder="请输入备注(可选)" :rows="2" />
      </a-form-item>
    </a-form>
  </a-modal>
</template>

<script setup lang="ts">
/**
 * 新建/修改客户档案弹窗(props.customer 为 null 表示新建)
 * 必填:客户名称/联系人/联系方式;地址与备注可选;
 * 修改客户不影响已引用该客户的历史报价单快照;失败提示由全局拦截器统一处理
 */
import { computed, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import { customerApi } from '@/api/customer';
import type { Customer } from '@/types/quotation';

interface Props {
  /** 弹窗可见性(v-model:open) */
  open: boolean;
  /** 编辑目标客户,null 表示新建 */
  customer: Customer | null;
}

interface Emits {
  (e: 'update:open', value: boolean): void;
  (e: 'success'): void;
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const formRef = ref();
const loading = ref(false);

/** 表单数据(address/remark 用空串表示未填,提交时转 undefined) */
const form = ref({
  customer_name: '',
  contact_name: '',
  contact_phone: '',
  address: '',
  remark: '',
});

/** 是否编辑模式 */
const isEdit = computed(() => !!props.customer);

/** 重置表单:编辑时回填目标客户,新建时清空 */
const resetForm = () => {
  form.value = {
    customer_name: props.customer?.customer_name ?? '',
    contact_name: props.customer?.contact_name ?? '',
    contact_phone: props.customer?.contact_phone ?? '',
    address: props.customer?.address ?? '',
    remark: props.customer?.remark ?? '',
  };
};

/** 提交:校验通过后按模式调用 create/update */
const handleSubmit = async () => {
  try {
    await formRef.value?.validate();
  } catch {
    return;
  }
  loading.value = true;
  try {
    if (isEdit.value && props.customer) {
      await customerApi.update({
        customer_id: props.customer.customer_id,
        customer_name: form.value.customer_name,
        contact_name: form.value.contact_name,
        contact_phone: form.value.contact_phone,
        address: form.value.address || undefined,
        remark: form.value.remark || undefined,
      });
      message.success('客户修改成功');
    } else {
      await customerApi.create({
        customer_name: form.value.customer_name,
        contact_name: form.value.contact_name,
        contact_phone: form.value.contact_phone,
        address: form.value.address || undefined,
        remark: form.value.remark || undefined,
      });
      message.success('客户创建成功');
    }
    emit('update:open', false);
    emit('success');
  } catch {
    // 失败已由全局拦截器提示
  } finally {
    loading.value = false;
  }
};

const handleCancel = () => {
  emit('update:open', false);
};

// 打开弹窗时重置表单并清除校验状态
watch(
  () => props.open,
  (val) => {
    if (!val) return;
    resetForm();
    formRef.value?.clearValidate();
  },
);
</script>
