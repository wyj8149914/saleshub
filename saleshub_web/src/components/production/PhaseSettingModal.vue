<template>
  <a-modal
    :open="open"
    :title="`${phaseName}阶段设置${productionNo ? ` - ${productionNo}` : ''}`"
    :confirm-loading="loading"
    :mask-closable="false"
    width="520px"
    ok-text="保存"
    cancel-text="取消"
    @ok="handleSubmit"
    @cancel="emit('update:open', false)"
  >
    <a-form layout="vertical">
      <a-row :gutter="12">
        <a-col :span="12">
          <a-form-item label="截止日期">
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
          负责人+截止日期齐全时自动在待办中心生成(名称:产品名称-工单编号-{{ phaseName }}),{{ phaseName }}完成自动完结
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
    </a-form>
  </a-modal>
</template>

<script setup lang="ts">
/**
 * 检验/包装阶段设置弹窗
 * 检验/包装各作为整阶段设置一份(挂在生产订单上,检验项不单独设置):
 * 截止日期/负责人/是否添加待办/待办备注
 * 保存调用 /production/phase/update,后端自动联动待办中心(待办名称:产品名称-工单编号-检验/包装)
 */
import { computed, reactive, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import { productionApi } from '@/api/production';
import { ProductionPhase } from '@/types/production';
import type { PhaseSetting } from '@/types/production';
import { useAuthStore } from '@/stores/auth';
import UserSelect from '@/components/todo/UserSelect.vue';

interface UserOption {
  label: string;
  value: string;
}

interface Props {
  /** 弹窗可见性(v-model:open) */
  open: boolean;
  /** 目标阶段:1-检验,2-包装 */
  phase: ProductionPhase;
  /** 生产订单 ID */
  productionId: string;
  /** 生产订单编号(标题与待办联动提示用) */
  productionNo?: string;
  /** 当前阶段设置值(打开时回填) */
  setting: PhaseSetting | null;
  /** 缓存的全量用户选项(负责人下拉) */
  userOptions?: UserOption[];
}

const props = withDefaults(defineProps<Props>(), {
  productionNo: '',
  setting: null,
  userOptions: undefined,
});

interface Emits {
  (e: 'update:open', value: boolean): void;
  (e: 'success'): void;
}

const emit = defineEmits<Emits>();
const authStore = useAuthStore();

/** 阶段中文名(标题与提示用) */
const phaseName = computed(() => (props.phase === ProductionPhase.INSPECTION ? '检验' : '包装'));

const loading = ref(false);

const form = reactive({
  deadline: undefined as string | undefined,
  owner_user_id: undefined as string | undefined,
  add_todo: 2,
  todo_remark: '',
});

/** 打开时按当前阶段设置回填表单 */
watch(
  () => [props.open, props.phase, props.setting],
  ([open]) => {
    if (open) {
      form.deadline = props.setting?.deadline ?? undefined;
      form.owner_user_id = props.setting?.owner_user_id ?? undefined;
      form.add_todo = props.setting?.add_todo ?? 2;
      form.todo_remark = props.setting?.todo_remark ?? '';
    }
  },
);

/** 保存阶段设置(整份提交,后端联动待办) */
const handleSubmit = async () => {
  if (!authStore.user) return;
  loading.value = true;
  try {
    const res = await productionApi.updatePhaseSetting({
      user_id: authStore.user.user_id,
      production_id: props.productionId,
      phase: props.phase,
      deadline: form.deadline,
      owner_user_id: form.owner_user_id,
      add_todo: form.add_todo,
      // 待办备注始终传入,清空后保存表示清除已生成的待办备注
      todo_remark: form.todo_remark,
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
