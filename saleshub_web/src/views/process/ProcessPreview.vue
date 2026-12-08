<template>
  <div class="page">
    <div class="page-head">
      <!-- 第一行:筛选条件与查询/重置 -->
      <a-space :size="12" wrap>
        <a-input
          v-model:value="filterKeyword"
          placeholder="流程名称关键字"
          style="width: 220px"
          allow-clear
          @press-enter="handleSearch"
        />

        <a-button type="primary" @click="handleSearch">查询</a-button>
        <a-button @click="handleReset">重置</a-button>
        <a-button v-if="isAdmin" type="primary" @click="openProcessForm(null)">
          <template #icon>
            <PlusOutlined />
          </template>
          新建流程
        </a-button>
        <a-button v-if="isAdmin" type="primary" @click="categoryModalOpen = true">
          <template #icon>
            <AppstoreOutlined />
          </template>
          管理分类
        </a-button>
      </a-space>
    </div>

    <a-card :bordered="false" class="table-card">
      <!-- 分类 tab 切换:全部 + 逐个分类(仅正常状态分类) -->
      <a-tabs v-model:active-key="categoryTabKey" class="list-tabs" @change="handleSearch">
        <a-tab-pane key="all" tab="全部" />
        <a-tab-pane v-for="category in categories" :key="category.category_id" :tab="category.category_name" />
      </a-tabs>

      <a-table
        :columns="columns"
        :data-source="records"
        :loading="loading"
        :pagination="{
          current: pageIndex,
          pageSize,
          total,
          showSizeChanger: true,
          showTotal: (t: number) => `共 ${t} 条`,
          onChange: handlePageChange,
        }"
        bordered
        :row-key="(record: ProcessListItem) => record.process_id"
        :scroll="{ x: 'max-content' }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'category_name'">
            {{ record.category_name || '-' }}
          </template>

          <template v-else-if="column.key === 'status'">
            <a-tag v-if="record.status === 2" color="red">已停用</a-tag>
            <a-tag v-else color="success">正常</a-tag>
          </template>

          <template v-else-if="column.key === 'create_time'">
            {{ formatDateTime(record.create_time) }}
          </template>

          <template v-else-if="column.key === 'action'">
            <!-- 预览:所有人可见,流程图只读展示 -->
            <a-button type="link" size="small" @click="openPreview(record as ProcessListItem)">预览</a-button>
            <template v-if="isAdmin">
              <!-- 详情:仅管理员,内含节点维护 -->
              <a-button type="link" size="small" @click="openDetail(record as ProcessListItem)">详情</a-button>
              <a-button type="link" size="small" @click="openProcessForm(record as ProcessListItem)">编辑</a-button>
              <!-- 停用:行内二次确认;停用后默认列表不可见,可通过「显示已停用」找回 -->
              <a-popconfirm
                v-if="record.status === 1"
                title="确定要停用此流程吗？"
                ok-text="停用"
                cancel-text="取消"
                placement="left"
                @confirm="handleDeleteProcess(record as ProcessListItem)"
              >
                <a-button type="link" size="small" danger>删除</a-button>
              </a-popconfirm>
              <a-button v-else type="link" size="small" @click="handleRestoreProcess(record as ProcessListItem)"
                >恢复</a-button
              >
            </template>
          </template>
        </template>
      </a-table>
    </a-card>

    <!-- 新建/编辑流程弹窗 -->
    <ProcessFormModal
      v-model:open="processFormOpen"
      :process="editingProcess"
      :categories="categories"
      @success="onProcessFormSuccess"
    />
    <!-- 分类管理弹窗 -->
    <CategoryManageModal v-model:open="categoryModalOpen" @success="loadCategories" />
    <!-- 流程预览弹窗(流程图,所有人可见) -->
    <ProcessFlowModal v-model:open="previewOpen" :process-id="previewProcessId" />
    <!-- 流程详情弹窗(含节点维护,仅管理员入口) -->
    <ProcessDetailModal v-model:open="detailOpen" :process-id="detailProcessId" />
  </div>
</template>

<script setup lang="ts">
/**
 * 流程预览页:流程知识库列表,表格样式与发票列表一致
 * - 筛选:分类 tab/名称关键字;管理员可维护分类与流程
 * - 操作:预览(所有人,流程图只读)、详情(仅管理员,抽屉内含节点维护)、编辑、停用/恢复(仅管理员)
 */
import { computed, onMounted, ref } from 'vue';
import { message } from 'ant-design-vue';
import { PlusOutlined, AppstoreOutlined } from '@ant-design/icons-vue';
import { processApi, processCategoryApi } from '@/api/process';
import { CATEGORY_TYPE_PROCESS } from '@/constants/category';
import { useAuthStore } from '@/stores/auth';
import type { ProcessCategory, ProcessListItem } from '@/types/process';
import ProcessFormModal from '@/components/process/ProcessFormModal.vue';
import CategoryManageModal from '@/components/process/CategoryManageModal.vue';
import ProcessFlowModal from '@/components/process/ProcessFlowModal.vue';
import ProcessDetailModal from '@/components/process/ProcessDetailModal.vue';

const authStore = useAuthStore();
const isAdmin = computed(() => authStore.isAdmin);

const columns = [
  // fixed left 列须从第 0 列开始连续(antd 校验),分类与流程名称一同固定
  { title: '分类', dataIndex: 'category_name', key: 'category_name', width: 140, fixed: 'left' as const },
  {
    title: '流程名称',
    dataIndex: 'process_name',
    key: 'process_name',
    width: 260,
    fixed: 'left' as const,
    ellipsis: true,
  },
  { title: '创建时间', dataIndex: 'create_time', key: 'create_time', width: 180 },
  { title: '操作', key: 'action', width: 220, fixed: 'right' as const },
];

// ============ 分类状态 ============
/** 分类 tab 数据源(仅正常状态分类,停用分类不可选但管理员可在管理弹窗恢复) */
const categories = ref<ProcessCategory[]>([]);

/** 分类 tab 的 activeKey('all'-全部),与 filterCategoryId 双向同步 */
const categoryTabKey = computed<string>({
  get: () => filterCategoryId.value ?? 'all',
  set: (key) => {
    filterCategoryId.value = key === 'all' ? undefined : key;
  },
});

/** 加载分类下拉选项(只取正常状态的流程分类,列表筛选与新建流程共用) */
const loadCategories = async () => {
  try {
    const res = await processCategoryApi.list({ category_type: CATEGORY_TYPE_PROCESS });
    categories.value = res.datas.items || [];
  } catch {
    // 错误已由全局拦截器提示
  }
};

// ============ 列表状态 ============
const loading = ref(false);
const records = ref<ProcessListItem[]>([]);
const pageIndex = ref(1);
const pageSize = ref(10);
const total = ref(0);
const filterCategoryId = ref<string | undefined>(undefined);
const filterKeyword = ref('');
/** 管理员"显示已停用"开关 */
const showStopped = ref(false);

/** 加载流程列表(筛选/翻页/开关切换共用) */
const loadList = async () => {
  const userId = authStore.user?.user_id;
  loading.value = true;
  try {
    const res = await processApi.list({
      pageIndex: pageIndex.value,
      pageSize: pageSize.value,
      category_id: filterCategoryId.value,
      keyword: filterKeyword.value.trim() || undefined,
      // include_stopped 仅管理员生效,普通用户传了后端也会忽略
      user_id: isAdmin.value ? userId : undefined,
      include_stopped: isAdmin.value && showStopped.value ? 1 : undefined,
    });
    records.value = res.datas.items || [];
    total.value = res.datas.total || 0;
  } catch {
    // 错误已由全局拦截器提示
  } finally {
    loading.value = false;
  }
};

/** 查询(重置页码) */
const handleSearch = () => {
  pageIndex.value = 1;
  loadList();
};

/** 重置筛选条件并刷新 */
const handleReset = () => {
  filterCategoryId.value = undefined;
  filterKeyword.value = '';
  showStopped.value = false;
  pageIndex.value = 1;
  loadList();
};

const handlePageChange = (page: number, size: number) => {
  pageIndex.value = page;
  pageSize.value = size;
  loadList();
};

// ============ 流程维护 ============
const processFormOpen = ref(false);
/** 编辑目标(列表项,弹窗仅取标识与回填字段) */
const editingProcess = ref<Pick<ProcessListItem, 'process_id' | 'process_name' | 'category_id'> | null>(null);

/** 打开新建(传 null)/编辑流程弹窗 */
const openProcessForm = (process: Pick<ProcessListItem, 'process_id' | 'process_name' | 'category_id'> | null) => {
  editingProcess.value = process;
  processFormOpen.value = true;
};

/** 流程表单保存成功:刷新列表与分类下拉 */
const onProcessFormSuccess = () => {
  loadList();
  loadCategories();
};

/**
 * 停用流程:popconfirm 二次确认 → 调接口 → 成功后刷新列表
 * 若当前页停用最后一条且不在第一页,自动回退一页,避免看到空页
 */
const handleDeleteProcess = async (record: ProcessListItem) => {
  const userId = authStore.user?.user_id;
  if (!userId) return;
  try {
    await processApi.delete({ user_id: userId, process_id: record.process_id });
    message.success('已停用');
    if (records.value.length === 1 && pageIndex.value > 1) {
      pageIndex.value -= 1;
    }
    loadList();
  } catch {
    // 错误已由全局拦截器提示
  }
};

/** 恢复已停用的流程 */
const handleRestoreProcess = async (record: ProcessListItem) => {
  const userId = authStore.user?.user_id;
  if (!userId) return;
  try {
    await processApi.restore({ user_id: userId, process_id: record.process_id });
    message.success('已恢复');
    loadList();
  } catch {
    // 错误已由全局拦截器提示
  }
};

// ============ 预览抽屉(流程图,所有人) ============
const previewOpen = ref(false);
const previewProcessId = ref('');

const openPreview = (record: ProcessListItem) => {
  previewProcessId.value = record.process_id;
  previewOpen.value = true;
};

// ============ 详情抽屉(仅管理员) ============
const detailOpen = ref(false);
const detailProcessId = ref('');

const openDetail = (record: ProcessListItem) => {
  detailProcessId.value = record.process_id;
  detailOpen.value = true;
};

// ============ 分类管理弹窗 ============
const categoryModalOpen = ref(false);

/** 时间格式化为本地日期时间 */
const formatDateTime = (date: string | null): string => {
  if (!date) return '-';
  return new Date(date).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
};

onMounted(() => {
  loadCategories();
  loadList();
});
</script>

<style scoped lang="scss">
.page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

/* 头部两行布局:第一行筛选条件,第二行操作按钮 */
.page-head {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
}

.action-buttons {
  margin-top: 12px;
}

/* 分类 tab:去掉默认下边距,由 .page 的 gap 控制间距 */
.list-tabs :deep(.ant-tabs-nav) {
  margin-bottom: 0;
}

.table-card {
  border-radius: 12px;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
}

.table-card :deep(.ant-card-body) {
  padding: 0;
}

.table-card :deep(.ant-table-tbody > tr:hover > td) {
  background: #dce8f5;
}
</style>
