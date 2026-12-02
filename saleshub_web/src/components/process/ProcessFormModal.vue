<template>
  <a-modal
    :open="open"
    :title="isEditMode ? '编辑流程' : '新建流程'"
    :confirm-loading="loading"
    :mask-closable="false"
    width="460px"
    ok-text="提交"
    cancel-text="取消"
    @ok="handleSubmit"
    @cancel="emit('update:open', false)"
  >
    <a-form ref="formRef" :model="form" layout="vertical">
      <a-form-item label="所属分类" name="category_id" :rules="[{ required: true, message: '请选择流程分类' }]">
        <a-select v-model:value="form.category_id" placeholder="请选择流程分类" :options="categoryOptions" />
      </a-form-item>
      <a-form-item label="流程名称" name="process_name" :rules="[{ required: true, message: '请输入流程名称' }]">
        <a-input v-model:value="form.process_name" placeholder="请输入流程名称" :maxlength="100" show-count />
      </a-form-item>
    </a-form>
  </a-modal>
</template>

<script setup lang="ts">
/**
 * 新建/编辑流程弹窗
 * 编辑模式由是否传入 process 决定;分类必填,名称最长 100 字
 */
import { computed, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import { processApi } from '@/api/process';
import { useAuthStore } from '@/stores/auth';
import type { ProcessCategory, ProcessListItem } from '@/types/process';

interface Props {
  /** 弹窗可见性(v-model:open) */
  open: boolean;
  /** 编辑目标流程,不传为新建;仅需标识与回填字段(列表项/详情对象均可) */
  process?: Pick<ProcessListItem, 'process_id' | 'process_name' | 'category_id'> | null;
  /** 可选分类(仅正常状态) */
  categories: ProcessCategory[];
}

interface Emits {
  (e: 'update:open', value: boolean): void;
  (e: 'success'): void;
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const authStore = useAuthStore();

const isEditMode = computed(() => !!props.process);

/** 分类下拉选项 */
const categoryOptions = computed(() =>
  props.categories.map((category) => ({
    label: category.category_name,
    value: category.category_id,
  })),
);

const formRef = ref();
const loading = ref(false);
const form = ref({
  category_id: undefined as string | undefined,
  process_name: '',
});

const handleSubmit = async () => {
  try {
    await formRef.value?.validate();
  } catch {
    return;
  }

  const userId = authStore.user?.user_id;
  if (!userId) {
    message.error('用户信息缺失,请重新登录后再试');
    return;
  }

  loading.value = true;
  try {
    if (isEditMode.value && props.process) {
      await processApi.update({
        user_id: userId,
        process_id: props.process.process_id,
        process_name: form.value.process_name.trim(),
        category_id: form.value.category_id,
      });
      message.success('修改成功');
    } else {
      await processApi.create({
        user_id: userId,
        process_name: form.value.process_name.trim(),
        category_id: form.value.category_id!,
      });
      message.success('创建成功');
    }
    emit('update:open', false);
    emit('success');
  } catch {
    // 失败已由全局拦截器提示
  } finally {
    loading.value = false;
  }
};

// 每次打开时初始化:编辑回填,新建重置
watch(
  () => props.open,
  (val) => {
    if (val) {
      form.value = {
        category_id: props.process?.category_id,
        process_name: props.process?.process_name || '',
      };
      formRef.value?.clearValidate();
    }
  },
);
</script>
