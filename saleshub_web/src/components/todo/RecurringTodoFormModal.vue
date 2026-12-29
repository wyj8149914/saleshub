<template>
  <a-modal
    :open="open"
    :title="isEdit ? '修改周期待办' : '新建周期待办'"
    :confirm-loading="loading"
    :mask-closable="false"
    width="720px"
    ok-text="提交"
    cancel-text="取消"
    @ok="handleSubmit"
    @cancel="emit('update:open', false)"
  >
    <a-form ref="formRef" :model="form" layout="vertical">
      <a-row :gutter="12">
        <a-col :span="12">
          <a-form-item
            label="事项名称"
            name="title"
            :rules="[{ required: true, message: '请输入事项名称' }]"
            extra="生成待办的标题 = 周期标识 + 事项名称,如「2026年1月整理发票」"
          >
            <a-input v-model:value="form.title" placeholder="如:整理发票" :maxlength="100" show-count />
          </a-form-item>
        </a-col>
        <a-col :span="12">
          <a-form-item label="待办类型" name="type_id" :rules="[{ required: true, message: '请选择待办类型' }]">
            <a-select
              v-model:value="form.type_id"
              placeholder="请选择待办类型"
              allow-clear
              :loading="typesLoading"
              :options="typeOptions"
            />
          </a-form-item>
        </a-col>
      </a-row>

      <a-row :gutter="12">
        <a-col :span="12">
          <a-form-item
            label="生成周期"
            name="cycle_type"
            :rules="[{ required: true, message: '请选择生成周期' }]"
            :extra="cycleHint"
          >
            <a-select v-model:value="form.cycle_type" placeholder="请选择生成周期" :options="cycleOptions" />
          </a-form-item>
        </a-col>
        <a-col :span="12">
          <a-form-item label="重要程度" name="priority" :rules="[{ required: true, message: '请选择重要程度' }]">
            <a-select v-model:value="form.priority" placeholder="请选择重要程度" :options="priorityOptions" />
          </a-form-item>
        </a-col>
      </a-row>

      <!-- 执行人:多选,至少 1 个、最多 20 个,生成实例时照抄 -->
      <a-form-item label="执行人" name="executor_ids" :rules="executorRules">
        <UserSelect v-model:value="form.executor_ids" multiple :user-options="userOptions" />
      </a-form-item>

      <a-form-item label="备注" name="remark">
        <a-textarea
          v-model:value="form.remark"
          placeholder="请输入备注(可选)"
          :rows="3"
          :maxlength="500"
          show-count
        />
      </a-form-item>

      <!-- 新建提示:立即生成首条实例;编辑提示:变更从下个周期生效 -->
      <a-alert
        :message="isEdit ? '修改从下一个周期生效,已生成的待办不受影响' : '创建成功后立即生成本周期首条待办,之后按周期自动生成'"
        type="info"
        show-icon
      />
    </a-form>
  </a-modal>
</template>

<script setup lang="ts">
/**
 * 周期待办模板新建/编辑弹窗
 * - 字段:事项名称/待办类型/生成周期/重要程度(默认不重要不紧急)/执行人(多选)/备注
 * - 新建:创建成功后后端立即生成当前周期首条实例
 * - 编辑:经 /saleshub/recurringTodo/detail 回显完整数据,executor_ids 整体替换;
 *   变更从下个周期生效,修改周期类型时下次生成日期按新周期重算(后端处理)
 */
import { computed, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import { recurringTodoApi } from '@/api/recurringTodo';
import { todoTypeApi } from '@/api/todo';
import { useAuthStore } from '@/stores/auth';
import { RECURRING_CYCLE_LABELS, RecurringCycleType } from '@/types/recurringTodo';
import { TODO_PRIORITY_LABELS, TodoPriority } from '@/types/todo';
import type { RecurringTodo } from '@/types/recurringTodo';
import UserSelect from '@/components/todo/UserSelect.vue';

interface Props {
  /** 弹窗可见性(v-model:open) */
  open: boolean;
  /** 编辑目标列表行,null 表示新建 */
  recurring: RecurringTodo | null;
  /** 缓存的全量用户选项(主页面统一查询,执行人选择器不再重复请求) */
  userOptions?: { label: string; value: string }[];
}

interface Emits {
  (e: 'update:open', value: boolean): void;
  (e: 'success'): void;
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const authStore = useAuthStore();

const formRef = ref();
const loading = ref(false);
const MAX_EXECUTORS = 20;

// ============ 表单状态 ============
const form = ref({
  title: '',
  type_id: undefined as string | undefined,
  cycle_type: RecurringCycleType.WEEKLY as number,
  priority: TodoPriority.NOT_IMPORTANT_NOT_URGENT as number,
  executor_ids: [] as string[],
  remark: '',
});

/** 是否编辑模式 */
const isEdit = computed(() => !!props.recurring);

/** 执行人校验:至少 1 个、最多 20 个 */
const executorRules = [
  { required: true, message: '请选择执行人' },
  {
    validator: (_rule: unknown, value: string[]) => {
      if (!value || value.length === 0) return Promise.resolve();
      if (value.length > MAX_EXECUTORS) return Promise.reject(`执行人最多选择${MAX_EXECUTORS}个`);
      return Promise.resolve();
    },
  },
];

/** 周期选项 */
const cycleOptions = Object.entries(RECURRING_CYCLE_LABELS).map(([value, label]) => ({
  label,
  value: Number(value),
}));

/** 重要程度选项 */
const priorityOptions = Object.entries(TODO_PRIORITY_LABELS).map(([value, label]) => ({
  label,
  value: Number(value),
}));

/** 按所选周期展示截止日规则提示 */
const cycleHint = computed(() => {
  switch (form.value.cycle_type) {
    case RecurringCycleType.WEEKLY:
      return '周一至周日为一个周期,截止当周日';
    case RecurringCycleType.MONTHLY:
      return '自然月为一个周期,截止当月最后一天';
    case RecurringCycleType.QUARTERLY:
      return '自然季为一个周期(1-3月为第1季度),截止季末最后一天';
    case RecurringCycleType.YEARLY:
      return '自然年为一个周期,截止12月31日';
    default:
      return '';
  }
});

// ============ 待办类型选项 ============
const typesLoading = ref(false);
const typeOptions = ref<{ label: string; value: string }[]>([]);

/** 加载待办类型下拉选项 */
const loadTypes = async () => {
  typesLoading.value = true;
  try {
    const res = await todoTypeApi.list();
    typeOptions.value = (res.datas.items || []).map((t) => ({ label: t.type_name, value: t.type_id }));
  } catch {
    typeOptions.value = [];
  } finally {
    typesLoading.value = false;
  }
};

// ============ 提交 ============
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
    if (isEdit.value && props.recurring) {
      // 修改:执行人整体替换;周期类型变更时后端重算下次生成日期
      const res = await recurringTodoApi.update({
        recurring_id: props.recurring.recurring_id,
        title: form.value.title.trim(),
        type_id: form.value.type_id,
        cycle_type: form.value.cycle_type,
        priority: form.value.priority,
        executor_ids: form.value.executor_ids,
        remark: form.value.remark || undefined,
        user_id: userId,
      });
      if (res.result === 0) {
        message.success('修改成功');
        emit('update:open', false);
        emit('success');
      }
    } else {
      const res = await recurringTodoApi.create({
        title: form.value.title.trim(),
        type_id: form.value.type_id as string,
        cycle_type: form.value.cycle_type,
        priority: form.value.priority,
        executor_ids: form.value.executor_ids,
        remark: form.value.remark || undefined,
        user_id: userId,
      });
      if (res.result === 0) {
        message.success('创建成功,已生成本周期首条待办');
        emit('update:open', false);
        emit('success');
      }
    }
  } catch {
    // 失败已由全局拦截器提示
  } finally {
    loading.value = false;
  }
};

// ============ 打开时初始化 ============
const resetForm = () => {
  form.value = {
    title: '',
    type_id: undefined,
    cycle_type: RecurringCycleType.WEEKLY,
    priority: TodoPriority.NOT_IMPORTANT_NOT_URGENT,
    executor_ids: [],
    remark: '',
  };
  formRef.value?.clearValidate();
};

watch(
  () => props.open,
  async (val) => {
    if (!val) return;
    resetForm();
    loadTypes();
    if (props.recurring) {
      // 编辑:加载详情回显(执行人列表与列表行不同,需取详情)
      const userId = authStore.user?.user_id ?? '';
      try {
        const res = await recurringTodoApi.detail({
          user_id: userId,
          recurring_id: props.recurring.recurring_id,
        });
        const detail = res.datas;
        form.value.title = detail.title;
        form.value.type_id = detail.type_id;
        form.value.cycle_type = detail.cycle_type;
        form.value.priority = detail.priority;
        form.value.executor_ids = detail.executors.map((e) => e.user_id);
        form.value.remark = detail.remark || '';
      } catch {
        // 详情加载失败由拦截器提示,关闭弹窗避免提交脏数据
        emit('update:open', false);
      }
    }
  },
);
</script>
