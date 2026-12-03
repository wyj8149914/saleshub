<template>
  <a-modal :open="open" title="流程预览" width="720px" :footer="null" :mask-closable="!loading" @cancel="handleClose">
    <a-spin :spinning="loading">
      <template v-if="detail">
        <!-- 流程信息 -->
        <div class="flow-head">
          <h3 class="flow-title">{{ detail.process_name }}</h3>
          <a-tag color="blue">{{ detail.category_name || '-' }}</a-tag>
        </div>

        <!-- 流程图:开始 → 节点序列(编号+连接线+箭头) → 结束 -->
        <div v-if="detail.nodes.length > 0" class="flow-chart">
          <div class="flow-marker">
            <span class="marker-pill start">开始</span>
          </div>

          <div v-for="(node, index) in detail.nodes" :key="node.node_id" class="flow-item">
            <div class="flow-rail">
              <span class="flow-index">{{ index + 1 }}</span>
              <span class="flow-line" />
              <span class="flow-arrow" />
            </div>
            <div class="flow-card">
              <div class="flow-node-name">{{ node.node_name }}</div>
              <p v-if="node.description" class="flow-node-desc">{{ node.description }}</p>
              <a-image v-if="node.image_url" :src="node.image_url" :width="180" :height="135" class="flow-node-image" />
            </div>
          </div>

          <div class="flow-marker">
            <span class="marker-pill end">结束</span>
          </div>
        </div>
        <a-empty v-else description="该流程暂无节点" />
      </template>
    </a-spin>
  </a-modal>
</template>

<script setup lang="ts">
/**
 * 流程预览弹窗(所有用户可见,纯查看不可修改)
 * 按 process_id 加载流程信息,以流程图形式展示:开始 → 节点序列(编号/说明/参考图) → 结束
 * 节点维护请使用「详情」弹窗(仅管理员)
 */
import { ref, watch } from 'vue';
import { processApi } from '@/api/process';
import type { ProcessDetailData } from '@/types/process';

interface Props {
  /** 弹窗可见性(v-model:open) */
  open: boolean;
  /** 待预览的流程 ID */
  processId: string;
}

interface Emits {
  (e: 'update:open', value: boolean): void;
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const loading = ref(false);
const detail = ref<ProcessDetailData | null>(null);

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
.flow-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 16px;
}

.flow-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
}

/* 流程图:编号圆点在左轨,连接线+箭头串联各节点卡片 */
.flow-marker {
  display: flex;
  justify-content: center;
  padding: 4px 0;
}

.marker-pill {
  padding: 2px 20px;
  border-radius: 12px;
  font-size: 12px;

  &.start {
    background: #f6ffed;
    color: #52c41a;
    border: 1px solid #b7eb8f;
  }

  &.end {
    background: #f5f5f5;
    color: #999;
    border: 1px solid #d9d9d9;
  }
}

.flow-item {
  display: flex;
  gap: 16px;
}

/* 左轨:编号圆点 + 连接线 + 箭头,串联上下节点 */
.flow-rail {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 32px;
  flex-shrink: 0;
}

.flow-index {
  width: 30px;
  height: 30px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: #1677ff;
  color: #fff;
  font-weight: 500;
}

.flow-line {
  width: 2px;
  flex: 1;
  min-height: 8px;
  background: #d9d9d9;
}

.flow-arrow {
  width: 0;
  height: 0;
  border-left: 5px solid transparent;
  border-right: 5px solid transparent;
  border-top: 6px solid #d9d9d9;
}

/* 节点卡片 */
.flow-card {
  flex: 1;
  min-width: 0;
  margin-bottom: 12px;
  padding: 12px 16px;
  border: 1px solid #f0f0f0;
  border-radius: 8px;
  background: #fff;
}

.flow-node-name {
  font-weight: 500;
}

.flow-node-desc {
  margin: 6px 0 0;
  color: #666;
  white-space: pre-wrap;
}

.flow-node-image {
  margin-top: 8px;
}
</style>
