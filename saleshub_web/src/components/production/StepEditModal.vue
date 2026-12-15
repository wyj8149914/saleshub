<template>
  <a-modal
    :open="open"
    :title="`编辑步骤 - ${step?.step_name || ''}`"
    :confirm-loading="loading"
    :mask-closable="false"
    width="520px"
    ok-text="保存"
    cancel-text="取消"
    @ok="handleSubmit"
    @cancel="emit('update:open', false)"
  >
    <a-form layout="vertical">
      <a-form-item label="步骤名称">
        <a-input v-model:value="form.step_name" placeholder="步骤名称" :maxlength="50" />
      </a-form-item>

      <a-row :gutter="12">
        <a-col :span="12">
          <a-form-item label="截止日期(排单期)">
            <a-date-picker
              v-model:value="form.deadline"
              placeholder="选择截止日期"
              style="width: 100%"
              format="YYYY-MM-DD"
              value-format="YYYY-MM-DD"
            />
          </a-form-item>
        </a-col>
        <a-col :span="12">
          <a-form-item label="负责人">
            <UserSelect v-model:value="form.owner_user_id" :multiple="false" :user-options="userOptions" />
          </a-form-item>
        </a-col>
      </a-row>

      <a-form-item label="是否添加待办">
        <a-switch
          :checked="form.add_todo === 2"
          checked-children="添加"
          un-checked-children="不添加"
          @change="(checked: boolean | string | number) => (form.add_todo = checked ? 2 : 1)"
        />
        <span class="todo-hint">
          负责人+截止日期齐全时自动在待办中心生成(名称:产品名称-工单编号-步骤名称),步骤完成自动完结
        </span>
      </a-form-item>

      <!-- 待办备注:开启添加待办时可填,写入自动生成的待办备注 -->
      <a-form-item v-if="form.add_todo === 2" label="待办备注(选填)">
        <a-textarea
          v-model:value="form.todo_remark"
          placeholder="将写入自动生成的待办备注,未填时为「生产订单自动生成」"
          :rows="2"
          :maxlength="200"
        />
      </a-form-item>

      <!-- 制备型步骤专属 -->
      <template v-if="step?.step_type === StepType.MAKE">
        <a-form-item label="制备方式">
          <a-radio-group v-model:value="form.make_type">
            <a-radio :value="MakeType.SELF">自制</a-radio>
            <a-radio :value="MakeType.OUTSOURCED">外包</a-radio>
          </a-radio-group>
        </a-form-item>
        <a-form-item label="供应商名称/备注">
          <a-input v-model:value="form.supplier_note" placeholder="外包时可填供应商名称(选填)" :maxlength="200" />
        </a-form-item>
      </template>
    </a-form>
  </a-modal>
</template>

<script setup lang="ts">
/**
 * 生产步骤编辑弹窗
 * 编辑基座字段(名称/截止日期/负责人/添加待办/待办备注);制备型步骤额外编辑自制/外包与供应商备注
 * 保存调用 /production/step/update,后端自动联动待办中心(待办名称:产品名称-工单编号-步骤名称)
 */
import { reactive, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import { productionApi } from '@/api/production';
import { MakeType, StepType } from '@/types/production';
import type { ProductionStep } from '@/types/production';
import { useAuthStore } from '@/stores/auth';
import UserSelect from '@/components/todo/UserSelect.vue';

interface UserOption {
  label: string;
  value: string;
}

interface Props {
  /** 弹窗可见性(v-model:open) */
  open: boolean;
  /** 目标步骤(含所属生产订单编号,由父级传入) */
  step: ProductionStep | null;
  /** 步骤所属生产订单编号(用于待办联动提示) */
  productionNo?: string;
  /** 缓存的全量用户选项(负责人下拉) */
  userOptions?: UserOption[];
}

const props = withDefaults(defineProps<Props>(), {
  productionNo: '',
  userOptions: undefined,
});

interface Emits {
  (e: 'update:open', value: boolean): void;
  (e: 'success'): void;
}

const emit = defineEmits<Emits>();
const authStore = useAuthStore();

const loading = ref(false);

const form = reactive({
  step_name: '',
  deadline: undefined as string | undefined,
  owner_user_id: undefined as string | undefined,
  add_todo: 2,
  todo_remark: '',
  make_type: MakeType.SELF as MakeType,
  supplier_note: '',
});

/** 打开时按目标步骤回填表单 */
watch(
  () => [props.open, props.step],
  ([open]) => {
    if (open && props.step) {
      form.step_name = props.step.step_name;
      form.deadline = props.step.deadline ?? undefined;
      form.owner_user_id = props.step.owner_user_id ?? undefined;
      form.add_todo = props.step.add_todo;
      form.todo_remark = props.step.todo_remark ?? '';
      form.make_type = props.step.make_type ?? MakeType.SELF;
      form.supplier_note = props.step.supplier_note ?? '';
    }
  },
);

/** 保存步骤修改 */
const handleSubmit = async () => {
  if (!props.step || !authStore.user) return;
  if (!form.step_name.trim()) {
    message.warning('步骤名称不能为空');
    return;
  }
  loading.value = true;
  try {
    const res = await productionApi.updateStep({
      user_id: authStore.user.user_id,
      step_id: props.step.step_id,
      step_name: form.step_name.trim(),
      deadline: form.deadline,
      owner_user_id: form.owner_user_id,
      add_todo: form.add_todo,
      // 待办备注始终传入,清空后保存表示清除已生成的待办备注
      todo_remark: form.todo_remark,
      make_type: props.step.step_type === StepType.MAKE ? form.make_type : undefined,
      supplier_note: props.step.step_type === StepType.MAKE ? form.supplier_note || undefined : undefined,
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
</script>

<style scoped>
.todo-hint {
  margin-left: 12px;
  font-size: 12px;
  color: #a1a1aa;
}
</style>
