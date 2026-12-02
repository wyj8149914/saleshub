<template>
  <div class="page process-page">
    <div class="layout">
      <!-- 左侧:分类筛选 + 流程列表 -->
      <a-card :bordered="false" class="left-panel">
        <div class="filter-area">
          <a-select
            v-model:value="filterCategoryId"
            placeholder="全部分类"
            allow-clear
            class="category-select"
            :options="categoryOptions"
            @change="handleFilterChange"
          />
          <a-input-search
            v-model:value="filterKeyword"
            placeholder="流程名称关键字"
            allow-clear
            @search="handleFilterChange"
          />
          <div v-if="isAdmin" class="left-actions">
            <a-checkbox v-model:checked="showStopped" @change="handleFilterChange">显示已停用</a-checkbox>
            <a-space :size="8">
              <a-button size="small" @click="categoryModalOpen = true">管理分类</a-button>
              <a-button type="primary" size="small" @click="openProcessForm(null)">
                <template #icon>
                  <PlusOutlined />
                </template>
                新建流程
              </a-button>
            </a-space>
          </div>
        </div>

        <a-spin :spinning="listLoading">
          <div class="process-list">
            <div
              v-for="item in processList"
              :key="item.process_id"
              class="process-item"
              :class="{ active: item.process_id === currentProcessId }"
              @click="selectProcess(item)"
            >
              <div class="process-name">
                {{ item.process_name }}
                <a-tag v-if="item.status === 2" color="red" class="stopped-tag">已停用</a-tag>
              </div>
              <div class="process-meta">{{ item.category_name || '-' }} · {{ formatDateTime(item.create_time) }}</div>
            </div>
            <a-empty v-if="!listLoading && processList.length === 0" description="暂无流程" />
          </div>
        </a-spin>
        <a-pagination
          v-model:current="pageIndex"
          v-model:page-size="pageSize"
          :total="total"
          size="small"
          class="list-pagination"
          @change="loadProcessList"
        />
      </a-card>

      <!-- 右侧:流程详情(节点列表) -->
      <a-card :bordered="false" class="right-panel">
        <template v-if="detail">
          <div class="detail-head">
            <h2 class="detail-title">
              {{ detail.process_name }}
              <a-tag v-if="detailStopped" color="red">已停用</a-tag>
            </h2>
            <a-space v-if="isAdmin" :size="8" class="detail-actions">
              <a-button size="small" @click="openProcessForm(detail)">编辑流程</a-button>
              <a-popconfirm
                v-if="!detailStopped"
                title="停用后左侧列表将不可见(可通过「显示已停用」找回),确定停用吗？"
                ok-text="停用"
                cancel-text="取消"
                @confirm="handleDeleteProcess"
              >
                <a-button danger size="small">停用</a-button>
              </a-popconfirm>
              <a-button v-else size="small" @click="handleRestoreProcess">恢复</a-button>
            </a-space>
          </div>

          <div class="node-list">
            <div v-for="(node, index) in detail.nodes" :key="node.node_id" class="node-item">
              <div class="node-index">{{ index + 1 }}</div>
              <div class="node-body">
                <div class="node-head">
                  <span class="node-name">{{ node.node_name }}</span>
                  <a-space v-if="isAdmin" :size="0" class="node-actions">
                    <a-button type="link" size="small" @click="openNodeForm(node)">编辑</a-button>
                    <a-button type="link" size="small" :disabled="index === 0" @click="handleMoveNode(node, 1)">
                      上移
                    </a-button>
                    <a-button
                      type="link"
                      size="small"
                      :disabled="index === detail.nodes.length - 1"
                      @click="handleMoveNode(node, 2)"
                    >
                      下移
                    </a-button>
                    <a-popconfirm
                      title="确定停用该节点吗？"
                      ok-text="停用"
                      cancel-text="取消"
                      @confirm="handleDeleteNode(node)"
                    >
                      <a-button type="link" danger size="small">删除</a-button>
                    </a-popconfirm>
                  </a-space>
                </div>
                <p v-if="node.description" class="node-desc">{{ node.description }}</p>
                <a-image-group v-if="node.image_urls && node.image_urls.length > 0" class="node-images">
                  <a-image
                    v-for="(url, imgIndex) in node.image_urls"
                    :key="imgIndex"
                    :src="url"
                    :width="120"
                    :height="90"
                    class="node-image"
                  />
                </a-image-group>
              </div>
            </div>
            <a-empty v-if="detail.nodes.length === 0" description="暂无节点,点击下方按钮添加" />
          </div>

          <a-button v-if="isAdmin" block class="add-node-btn" @click="openNodeForm(null)">
            <template #icon>
              <PlusOutlined />
            </template>
            新增节点
          </a-button>
        </template>
        <a-empty v-else class="detail-empty" description="从左侧选择一条流程查看" />
      </a-card>
    </div>

    <!-- 新建/编辑流程弹窗 -->
    <ProcessFormModal
      v-model:open="processFormOpen"
      :process="editingProcess"
      :categories="categories"
      @success="onProcessFormSuccess"
    />
    <!-- 新增/编辑节点弹窗 -->
    <ProcessNodeFormModal
      v-model:open="nodeFormOpen"
      :node="editingNode"
      :process-id="currentProcessId"
      @success="loadDetail"
    />
    <!-- 分类管理弹窗 -->
    <CategoryManageModal v-model:open="categoryModalOpen" @success="loadCategories" />
  </div>
</template>

<script setup lang="ts">
/**
 * 流程预览页:流程知识库的浏览与维护入口
 * - 单页左右布局:左侧分类筛选+流程列表(创建时间倒序),右侧选中流程的节点详情
 * - 管理员可见全部编辑操作(流程/节点维护、分类管理、显示已停用开关),普通用户纯只读
 */
import { computed, onMounted, ref } from 'vue';
import { message } from 'ant-design-vue';
import { PlusOutlined } from '@ant-design/icons-vue';
import { processApi, processCategoryApi } from '@/api/process';
import { useAuthStore } from '@/stores/auth';
import type { ProcessCategory, ProcessDetailData, ProcessListItem, ProcessNodeItem } from '@/types/process';
import ProcessFormModal from '@/components/process/ProcessFormModal.vue';
import ProcessNodeFormModal from '@/components/process/ProcessNodeFormModal.vue';
import CategoryManageModal from '@/components/process/CategoryManageModal.vue';

const authStore = useAuthStore();
const isAdmin = computed(() => authStore.isAdmin);

// ============ 分类状态 ============
/** 分类下拉选项(仅正常状态分类,停用分类不可选但管理员可在管理弹窗恢复) */
const categories = ref<ProcessCategory[]>([]);
const categoryOptions = computed(() =>
  categories.value.map((category) => ({
    label: category.category_name,
    value: category.category_id,
  })),
);

/** 加载分类下拉选项(只取正常状态,列表筛选与新建流程共用) */
const loadCategories = async () => {
  try {
    const res = await processCategoryApi.list();
    categories.value = res.datas.items || [];
  } catch {
    // 错误已由全局拦截器提示
  }
};

// ============ 流程列表状态 ============
const listLoading = ref(false);
const processList = ref<ProcessListItem[]>([]);
const total = ref(0);
const pageIndex = ref(1);
const pageSize = ref(20);
const filterCategoryId = ref<string | undefined>(undefined);
const filterKeyword = ref('');
/** 管理员"显示已停用"开关 */
const showStopped = ref(false);

/** 加载流程列表(筛选/翻页/开关切换共用) */
const loadProcessList = async () => {
  const userId = authStore.user?.user_id;
  listLoading.value = true;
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
    processList.value = res.datas.items || [];
    total.value = res.datas.total || 0;
  } catch {
    // 错误已由全局拦截器提示
  } finally {
    listLoading.value = false;
  }
};

/** 筛选条件变化:回到第一页重新查询 */
const handleFilterChange = () => {
  pageIndex.value = 1;
  loadProcessList();
};

// ============ 流程详情状态 ============
const detail = ref<ProcessDetailData | null>(null);
const currentProcessId = ref<string | null>(null);

/** 当前详情流程是否停用(列表项携带 status,停用流程从停用列表进入时展示恢复按钮) */
const detailStopped = computed(
  () => processList.value.find((item) => item.process_id === currentProcessId.value)?.status === 2,
);

/** 选中流程并加载详情 */
const selectProcess = (item: ProcessListItem) => {
  if (item.process_id === currentProcessId.value) return;
  currentProcessId.value = item.process_id;
  loadDetail();
};

/** 加载当前流程详情 */
const loadDetail = async () => {
  if (!currentProcessId.value) return;
  try {
    const res = await processApi.detail(currentProcessId.value);
    detail.value = res.datas;
  } catch {
    // 错误已由全局拦截器提示(如流程被停用后仍在列表中的边界情况)
  }
};

// ============ 流程维护 ============
const processFormOpen = ref(false);
/** 编辑目标(列表项或详情对象均可,弹窗仅取标识与回填字段) */
const editingProcess = ref<Pick<ProcessListItem, 'process_id' | 'process_name' | 'category_id'> | null>(null);

/** 打开新建(传 null)/编辑流程弹窗(列表项或详情对象均可) */
const openProcessForm = (process: Pick<ProcessListItem, 'process_id' | 'process_name' | 'category_id'> | null) => {
  editingProcess.value = process;
  processFormOpen.value = true;
};

/** 流程表单保存成功:刷新列表;编辑的是当前选中流程时同步刷新详情 */
const onProcessFormSuccess = () => {
  loadProcessList();
  loadCategories();
  if (editingProcess.value?.process_id === currentProcessId.value) {
    loadDetail();
  }
};

/** 停用当前流程 */
const handleDeleteProcess = async () => {
  const userId = authStore.user?.user_id;
  if (!userId || !currentProcessId.value) return;
  try {
    await processApi.delete({ user_id: userId, process_id: currentProcessId.value });
    message.success('已停用');
    loadProcessList();
  } catch {
    // 错误已由全局拦截器提示
  }
};

/** 恢复当前停用的流程 */
const handleRestoreProcess = async () => {
  const userId = authStore.user?.user_id;
  if (!userId || !currentProcessId.value) return;
  try {
    await processApi.restore({ user_id: userId, process_id: currentProcessId.value });
    message.success('已恢复');
    loadProcessList();
  } catch {
    // 错误已由全局拦截器提示
  }
};

// ============ 节点维护 ============
const nodeFormOpen = ref(false);
const editingNode = ref<ProcessNodeItem | null>(null);

/** 打开新增(传 null)/编辑(传节点)弹窗 */
const openNodeForm = (node: ProcessNodeItem | null) => {
  editingNode.value = node;
  nodeFormOpen.value = true;
};

/** 上移/下移节点(direction: 1-上移,2-下移) */
const handleMoveNode = async (node: ProcessNodeItem, direction: number) => {
  const userId = authStore.user?.user_id;
  if (!userId) return;
  try {
    await processApi.moveNode({ user_id: userId, node_id: node.node_id, direction });
    loadDetail();
  } catch {
    // 错误已由全局拦截器提示
  }
};

/** 停用节点 */
const handleDeleteNode = async (node: ProcessNodeItem) => {
  const userId = authStore.user?.user_id;
  if (!userId) return;
  try {
    await processApi.deleteNode({ user_id: userId, node_id: node.node_id });
    message.success('已删除');
    loadDetail();
  } catch {
    // 错误已由全局拦截器提示
  }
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
  });
};

onMounted(() => {
  loadCategories();
  loadProcessList();
});
</script>

<style scoped lang="scss">
.process-page {
  min-height: 100%;
}

/* 左右布局:左侧固定宽,右侧自适应 */
.layout {
  display: flex;
  gap: 16px;
  align-items: flex-start;
}

.left-panel {
  width: 320px;
  flex-shrink: 0;
}

.right-panel {
  flex: 1;
  min-width: 0;
}

.left-panel :deep(.ant-card-body),
.right-panel :deep(.ant-card-body) {
  padding: 16px;
}

/* 左侧筛选区 */
.filter-area {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 12px;
}

.category-select {
  width: 100%;
}

.left-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

/* 流程列表项 */
.process-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 120px;
}

.process-item {
  padding: 10px 12px;
  border: 1px solid #f0f0f0;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.2s;

  &:hover {
    border-color: #91caff;
    background: #f0f8ff;
  }

  &.active {
    border-color: #1677ff;
    background: #e6f4ff;
  }
}

.process-name {
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 8px;
}

.stopped-tag {
  margin-inline-end: 0;
}

.process-meta {
  margin-top: 4px;
  font-size: 12px;
  color: #999;
}

.list-pagination {
  margin-top: 12px;
  justify-content: center;
}

/* 右侧详情 */
.detail-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}

.detail-title {
  margin: 0;
  font-size: 18px;
  display: flex;
  align-items: center;
  gap: 8px;
}

/* 节点列表 */
.node-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.node-item {
  display: flex;
  gap: 12px;
  padding: 12px;
  border: 1px solid #f0f0f0;
  border-radius: 8px;
}

.node-index {
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: #1677ff;
  color: #fff;
  font-weight: 500;
}

.node-body {
  flex: 1;
  min-width: 0;
}

.node-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.node-name {
  font-weight: 500;
}

.node-desc {
  margin: 6px 0 0;
  color: #666;
  white-space: pre-wrap;
}

.node-images {
  margin-top: 8px;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.add-node-btn {
  margin-top: 12px;
}

.detail-empty {
  padding: 80px 0;
}
</style>
