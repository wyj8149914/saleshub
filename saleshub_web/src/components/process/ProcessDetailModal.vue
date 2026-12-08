<template>
  <a-modal :open="open" title="流程详情" width="860px" :footer="null" :mask-closable="!loading" @cancel="handleClose">
    <a-spin :spinning="loading">
      <template v-if="detail">
        <!-- 流程基本信息 -->
        <a-descriptions bordered :column="2" size="small" class="detail-desc">
          <a-descriptions-item label="流程名称">{{ detail.process_name }}</a-descriptions-item>
          <a-descriptions-item label="所属分类">{{ detail.category_name || '-' }}</a-descriptions-item>
          <a-descriptions-item label="创建时间" :span="2">
            {{ formatDateTime(detail.create_time) }}
          </a-descriptions-item>
        </a-descriptions>

        <!-- 节点列表 -->
        <div class="section-head">
          <h4 class="section-title">节点列表(共 {{ detail.nodes.length }} 个)</h4>
          <a-button v-if="isAdmin" type="primary" size="small" @click="openNodeForm(null)">
            <template #icon><PlusOutlined /></template>
            新增节点
          </a-button>
        </div>
        <a-table
          class="nodes-table"
          :columns="nodeColumns"
          :data-source="detail.nodes"
          :pagination="false"
          bordered
          :row-key="(record: ProcessNodeItem) => record.node_id"
        >
          <template #bodyCell="{ column, record, index }">
            <template v-if="column.key === 'idx'">
              {{ index + 1 }}
            </template>

            <template v-else-if="column.key === 'description'">
              <a-tooltip :title="record.description || ''">
                <span class="desc-cell">{{ record.description || '-' }}</span>
              </a-tooltip>
            </template>

            <template v-else-if="column.key === 'image'">
              <a-image v-if="record.image_url" :src="record.image_url" :width="56" :height="42" class="node-image" />
              <span v-else>-</span>
            </template>

            <template v-else-if="column.key === 'action'">
              <a-space :size="0">
                <a-button type="link" size="small" @click="openNodeForm(record as ProcessNodeItem)">编辑</a-button>
                <a-button
                  type="link"
                  size="small"
                  :disabled="index === 0"
                  @click="handleMoveNode(record as ProcessNodeItem, 1)"
                >
                  上移
                </a-button>
                <a-button
                  type="link"
                  size="small"
                  :disabled="index === detail.nodes.length - 1"
                  @click="handleMoveNode(record as ProcessNodeItem, 2)"
                >
                  下移
                </a-button>
                <a-popconfirm
                  title="确定停用该节点吗？"
                  ok-text="停用"
                  cancel-text="取消"
                  placement="left"
                  @confirm="handleDeleteNode(record as ProcessNodeItem)"
                >
                  <a-button type="link" size="small" danger>删除</a-button>
                </a-popconfirm>
              </a-space>
            </template>
          </template>
        </a-table>
      </template>
    </a-spin>

    <!-- 新增/编辑节点弹窗 -->
    <ProcessNodeFormModal
      v-model:open="nodeFormOpen"
      :node="editingNode"
      :process-id="processId"
      @success="loadDetail"
    />
  </a-modal>
</template>

<script setup lang="ts">
/**
 * 流程详情弹窗(仅管理员入口):按 process_id 加载流程信息与节点列表(表格展示)
 * - 打开时自动加载;流程不存在等错误由全局拦截器提示并自动关闭
 * - 管理员可在弹窗内维护节点(新增/编辑/上下移/删除)
 */
import { computed, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import { PlusOutlined } from '@ant-design/icons-vue';
import { processApi } from '@/api/process';
import { useAuthStore } from '@/stores/auth';
import type { ProcessDetailData, ProcessNodeItem } from '@/types/process';
import ProcessNodeFormModal from '@/components/process/ProcessNodeFormModal.vue';

interface Props {
  /** 弹窗可见性(v-model:open) */
  open: boolean;
  /** 待查询的流程 ID */
  processId: string;
}

interface Emits {
  (e: 'update:open', value: boolean): void;
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const authStore = useAuthStore();
const isAdmin = computed(() => authStore.isAdmin);

const loading = ref(false);
const detail = ref<ProcessDetailData | null>(null);

/** 节点表列:普通用户只读,隐藏操作列 */
const nodeColumns = computed(() => {
  const columns = [
    { title: '序号', key: 'idx', width: 60, align: 'center' as const },
    { title: '节点名称', dataIndex: 'node_name', key: 'node_name', width: 180, ellipsis: true },
    { title: '说明', dataIndex: 'description', key: 'description', ellipsis: true },
    { title: '参考图片', key: 'image', width: 100 },
  ];
  if (isAdmin.value) {
    columns.push({ title: '操作', key: 'action', width: 220 });
  }
  return columns;
});

// ============ 节点维护 ============
const nodeFormOpen = ref(false);
const editingNode = ref<ProcessNodeItem | null>(null);

/** 打开新增(传 null)/编辑(传节点)弹窗 */
const openNodeForm = (node: ProcessNodeItem | null) => {
  editingNode.value = node;
  nodeFormOpen.value = true;
};

/** 上移/下移节点(direction: 1-上移,2-下移),成功后刷新详情 */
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

/** 停用节点,成功后刷新详情 */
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

/** 时间格式化为本地日期时间 */
function formatDateTime(date: string | null): string {
  if (!date) return '-';
  return new Date(date).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** 加载流程详情;流程不存在等错误时自动关闭弹窗避免停留空白 */
async function loadDetail() {
  if (!props.processId) return;
  loading.value = true;
  detail.value = null;
  try {
    const res = await processApi.detail(props.processId);
    detail.value = res.datas;
  } catch {
    // 错误已由全局拦截器提示,自动关闭弹窗避免停留空白
    handleClose();
  } finally {
    loading.value = false;
  }
}

function handleClose() {
  emit('update:open', false);
}

// 打开时加载详情,关闭时清空数据
watch(
  () => props.open,
  (open) => {
    if (open) {
      loadDetail();
    } else {
      detail.value = null;
    }
  },
);
</script>

<style scoped lang="scss">
.detail-desc {
  margin-bottom: 20px;

  :deep(.ant-descriptions-item-label) {
    width: 100px;
  }
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.section-title {
  font-size: 14px;
  font-weight: 600;
  margin: 0;
}

/* 说明单元格:单行省略,悬浮 tooltip 看全文 */
.desc-cell {
  display: inline-block;
  max-width: 100%;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  vertical-align: bottom;
}
</style>
