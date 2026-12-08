<template>
  <a-modal
    :open="open"
    :title="template ? '编辑检验模板' : '新建检验模板'"
    :confirm-loading="loading"
    :mask-closable="false"
    width="640px"
    ok-text="保存"
    cancel-text="取消"
    @ok="handleSubmit"
    @cancel="emit('update:open', false)"
  >
    <a-form layout="vertical">
      <a-row :gutter="12">
        <a-col :span="12">
          <a-form-item label="模板名称" required>
            <a-input v-model:value="form.template_name" placeholder="如:标准检验项目" :maxlength="50" />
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

      <a-form-item label="检验项(创建生产订单时按此生成)" required>
        <div class="item-rows">
          <div v-for="(row, idx) in form.items" :key="idx" class="item-row">
            <span class="row-index">{{ idx + 1 }}</span>
            <a-input
              v-model:value="row.item_name"
              class="row-name"
              placeholder="检验项名称,如:功能检查"
              :maxlength="100"
            />
            <a-input
              v-model:value="row.criteria"
              class="row-criteria"
              placeholder="默认判定基准(选填)"
              :maxlength="500"
            />
            <a-button
              type="link"
              danger
              size="small"
              :disabled="form.items.length === 1"
              @click="removeItem(idx)"
            >
              <DeleteOutlined />
            </a-button>
          </div>
          <a-button type="link" size="small" @click="addItem">
            <PlusOutlined />
            添加检验项
          </a-button>
        </div>
      </a-form-item>
    </a-form>
  </a-modal>
</template>

<script setup lang="ts">
/**
 * 检验模板表单弹窗(新建/编辑共用)
 * 编辑检验项:名称+默认判定基准;保存时整体提交,后端整体替换模板项
 */
import { reactive, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import { PlusOutlined, DeleteOutlined } from '@ant-design/icons-vue';
import { productionApi } from '@/api/production';
import type { InspectionTemplate } from '@/types/production';
import { useAuthStore } from '@/stores/auth';

interface Props {
  /** 弹窗可见性(v-model:open) */
  open: boolean;
  /** 编辑目标模板,null 表示新建 */
  template: InspectionTemplate | null;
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
  items: [{ item_name: '', criteria: '' }],
});

/** 打开时回填(编辑)或重置(新建) */
watch(
  () => [props.open, props.template],
  ([open]) => {
    if (open) {
      if (props.template) {
        form.template_name = props.template.template_name;
        form.is_default = props.template.is_default;
        form.remark = props.template.remark ?? '';
        form.items = props.template.items.length
          ? props.template.items.map((i) => ({ item_name: i.item_name, criteria: i.criteria ?? '' }))
          : [{ item_name: '', criteria: '' }];
      } else {
        form.template_name = '';
        form.is_default = 1;
        form.remark = '';
        form.items = [{ item_name: '', criteria: '' }];
      }
    }
  }
);

const addItem = () => {
  form.items.push({ item_name: '', criteria: '' });
};

const removeItem = (idx: number) => {
  form.items.splice(idx, 1);
};

/** 保存模板(新建/编辑共用) */
const handleSubmit = async () => {
  if (!authStore.user) return;
  if (!form.template_name.trim()) {
    message.warning('请输入模板名称');
    return;
  }
  const validItems = form.items.filter((row) => row.item_name.trim());
  if (validItems.length === 0) {
    message.warning('请至少填写一个检验项');
    return;
  }
  loading.value = true;
  try {
    const payload = {
      user_id: authStore.user.user_id,
      template_name: form.template_name.trim(),
      is_default: form.is_default,
      remark: form.remark || undefined,
      items: validItems.map((row) => ({
        item_name: row.item_name.trim(),
        criteria: row.criteria || undefined,
      })),
    };
    const res = props.template
      ? await productionApi.updateInspectionTemplate({ ...payload, template_id: props.template.template_id })
      : await productionApi.createInspectionTemplate(payload);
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
.item-rows {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.item-row {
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
  width: 180px;
  flex-shrink: 0;
}

.row-criteria {
  flex: 1;
  min-width: 0;
}
</style>
