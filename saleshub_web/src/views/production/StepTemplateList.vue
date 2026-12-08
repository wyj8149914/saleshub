<template>
  <div class="page">
    <div class="page-head">
      <a-button v-if="isAdmin" type="primary" @click="openForm(null)">
        <template #icon><PlusOutlined /></template>
        新建模板
      </a-button>
    </div>

    <a-card :bordered="false" class="table-card">
      <a-table
        :columns="columns"
        :data-source="records"
        :loading="loading"
        :pagination="false"
        bordered
        row-key="template_id"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'is_default'">
            <a-tag v-if="record.is_default === 2" color="blue">默认</a-tag>
            <span v-else>-</span>
          </template>

          <template v-else-if="column.key === 'steps'">
            <a-tag v-for="(step, idx) in (record as StepTemplate).steps" :key="step.relation_id" class="step-tag">
              {{ Number(idx) + 1 }}.{{ step.step_name }}
              <span class="step-type">({{ STEP_TYPE_LABELS[step.step_type] }})</span>
            </a-tag>
          </template>

          <template v-else-if="column.key === 'action'">
            <a-button v-if="isAdmin" type="link" size="small" @click="openForm(record as StepTemplate)">编辑</a-button>
            <a-popconfirm
              v-if="isAdmin"
              title="确认删除该模板?已生成的生产订单不受影响"
              @confirm="handleDelete(record as StepTemplate)"
            >
              <a-button type="link" size="small" danger>删除</a-button>
            </a-popconfirm>
          </template>
        </template>
      </a-table>
    </a-card>

    <!-- 新建/编辑模板弹窗 -->
    <StepTemplateFormModal v-model:open="formOpen" :template="formTarget" @success="loadList" />
  </div>
</template>

<script setup lang="ts">
/**
 * 生产步骤模板管理页(生成制作菜单 -> 生成步骤)
 * 模板定义步骤序列(名称+类型+顺序),创建生产订单时选择使用;默认模板在未指定时自动套用
 */
import { computed, onMounted, ref } from 'vue';
import { message } from 'ant-design-vue';
import { PlusOutlined } from '@ant-design/icons-vue';
import { productionApi } from '@/api/production';
import { STEP_TYPE_LABELS } from '@/types/production';
import type { StepTemplate } from '@/types/production';
import { useAuthStore } from '@/stores/auth';
import StepTemplateFormModal from '@/components/production/StepTemplateFormModal.vue';

const authStore = useAuthStore();
const isAdmin = computed(() => authStore.isAdmin);

const columns = [
  { title: '模板名称', dataIndex: 'template_name', key: 'template_name', width: 180, fixed: 'left' as const },
  { title: '默认', key: 'is_default', width: 80 },
  { title: '步骤序列', key: 'steps' },
  { title: '备注', dataIndex: 'remark', key: 'remark', width: 200, ellipsis: true },
  { title: '创建时间', dataIndex: 'create_time', key: 'create_time', width: 170 },
  { title: '操作', key: 'action', width: 130, fixed: 'right' as const },
];

const loading = ref(false);
const records = ref<StepTemplate[]>([]);

const loadList = async () => {
  loading.value = true;
  try {
    const res = await productionApi.listStepTemplates();
    records.value = res.datas?.items || [];
  } catch {
    // 错误已由全局拦截器提示
  } finally {
    loading.value = false;
  }
};

// ============ 新建/编辑弹窗 ============
const formOpen = ref(false);
const formTarget = ref<StepTemplate | null>(null);

const openForm = (record: StepTemplate | null) => {
  formTarget.value = record;
  formOpen.value = true;
};

const handleDelete = async (record: StepTemplate) => {
  if (!authStore.user) return;
  try {
    const res = await productionApi.deleteStepTemplate({
      user_id: authStore.user.user_id,
      template_id: record.template_id,
    });
    if (res.result === 0) {
      message.success('已删除');
      loadList();
    } else {
      message.error(res.msg || '删除失败');
    }
  } catch {
    // 错误已由全局拦截器提示
  }
};

onMounted(loadList);
</script>

<style scoped lang="scss">
.page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.page-head {
  display: flex;
  justify-content: flex-start;
}

.table-card {
  border-radius: 12px;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
}

.table-card :deep(.ant-card-body) {
  padding: 0;
}

.step-tag {
  margin-bottom: 4px;
}

.step-type {
  color: #a1a1aa;
  font-size: 12px;
}
</style>
