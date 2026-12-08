<template>
  <a-modal
    :open="open"
    :title="template ? '编辑生产步骤模板' : '新建生产步骤模板'"
    :confirm-loading="loading"
    :mask-closable="false"
    width="560px"
    ok-text="保存"
    cancel-text="取消"
    @ok="handleSubmit"
    @cancel="emit('update:open', false)"
  >
    <a-form layout="vertical">
      <a-row :gutter="12">
        <a-col :span="12">
          <a-form-item label="模板名称" required>
            <a-input v-model:value="form.template_name" placeholder="如:标准生产步骤" :maxlength="50" />
          </a-form-item>
        </a-col>
        <a-col :span="12">
          <a-form-item label="设为默认模板">
            <a-switch
              :checked="form.is_default === 2"
              checked-children="默认"
              un-checked-children="否"
              @change="(checked: boolean | string | number) => (form.is_default = checked ? 2 : 1)"
            />
          </a-form-item>
        </a-col>
      </a-row>

      <a-form-item label="备注(可选)">
        <a-input v-model:value="form.remark" placeholder="备注" :maxlength="500" />
      </a-form-item>

      <a-form-item label="步骤序列(按顺序执行)" required>
        <div class="step-rows">
          <div v-for="(row, idx) in form.steps" :key="idx" class="step-row">
            <span class="row-index">{{ idx + 1 }}</span>
            <a-input
              v-model:value="row.step_name"
              class="row-name"
              placeholder="步骤名称,如:排单/备料BOM/制备"
              :maxlength="50"
            />
            <a-select v-model:value="row.step_type" class="row-type" :options="stepTypeOptions" />
            <a-button
              type="link"
              danger
              size="small"
              :disabled="form.steps.length === 1"
              @click="removeStep(idx)"
            >
              <DeleteOutlined />
            </a-button>
          </div>
          <a-button type="link" size="small" @click="addStep">
            <PlusOutlined />
            添加步骤
          </a-button>
        </div>
      </a-form-item>
    </a-form>
  </a-modal>
</template>

<script setup lang="ts">
/**
 * 生产步骤模板表单弹窗(新建/编辑共用)
 * 编辑步骤序列:名称+类型(普通/备料BOM/制备);保存时整体提交,后端整体替换模板项
 */
import { reactive, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import { PlusOutlined, DeleteOutlined } from '@ant-design/icons-vue';
import { productionApi } from '@/api/production';
import { STEP_TYPE_LABELS, StepType } from '@/types/production';
import type { StepTemplate } from '@/types/production';
import { useAuthStore } from '@/stores/auth';

interface Props {
  /** 弹窗可见性(v-model:open) */
  open: boolean;
  /** 编辑目标模板,null 表示新建 */
  template: StepTemplate | null;
}

const props = defineProps<Props>();

interface Emits {
  (e: 'update:open', value: boolean): void;
  (e: 'success'): void;
}

const emit = defineEmits<Emits>();
const authStore = useAuthStore();

const loading = ref(false);

const form = reactive({
  template_name: '',
  is_default: 1,
  remark: '',
  steps: [{ step_name: '', step_type: StepType.NORMAL as StepType }],
});

const stepTypeOptions = Object.entries(STEP_TYPE_LABELS).map(([value, label]) => ({
  label,
  value: Number(value),
}));

/** 打开时回填(编辑)或重置(新建) */
watch(
  () => [props.open, props.template],
  ([open]) => {
    if (open) {
      if (props.template) {
        form.template_name = props.template.template_name;
        form.is_default = props.template.is_default;
        form.remark = props.template.remark ?? '';
        form.steps = props.template.steps.length
          ? props.template.steps.map((s) => ({ step_name: s.step_name, step_type: s.step_type }))
          : [{ step_name: '', step_type: StepType.NORMAL }];
      } else {
        form.template_name = '';
        form.is_default = 1;
        form.remark = '';
        form.steps = [{ step_name: '', step_type: StepType.NORMAL }];
      }
    }
  }
);

const addStep = () => {
  form.steps.push({ step_name: '', step_type: StepType.NORMAL });
};

const removeStep = (idx: number) => {
  form.steps.splice(idx, 1);
};

/** 保存模板(新建/编辑共用) */
const handleSubmit = async () => {
  if (!authStore.user) return;
  if (!form.template_name.trim()) {
    message.warning('请输入模板名称');
    return;
  }
  const validSteps = form.steps.filter((row) => row.step_name.trim());
  if (validSteps.length === 0) {
    message.warning('请至少填写一个步骤');
    return;
  }
  loading.value = true;
  try {
    const payload = {
      user_id: authStore.user.user_id,
      template_name: form.template_name.trim(),
      is_default: form.is_default,
      remark: form.remark || undefined,
      steps: validSteps.map((row) => ({
        step_name: row.step_name.trim(),
        step_type: row.step_type,
      })),
    };
    const res = props.template
      ? await productionApi.updateStepTemplate({ ...payload, template_id: props.template.template_id })
      : await productionApi.createStepTemplate(payload);
    if (res.result === 0) {
      message.success(props.template ? '保存成功' : '创建成功');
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
</script>

<style scoped>
.step-rows {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.step-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.row-index {
  width: 20px;
  text-align: center;
  color: #52525b;
}

.row-name {
  flex: 1;
  min-width: 0;
}

.row-type {
  width: 120px;
  flex-shrink: 0;
}
</style>
