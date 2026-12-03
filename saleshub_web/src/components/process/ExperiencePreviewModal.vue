<template>
  <a-modal :open="open" title="经验预览" width="720px" :footer="null" @cancel="handleClose">
    <template v-if="record">
      <!-- 经验信息:纯查看,无任何编辑入口 -->
      <a-descriptions bordered :column="2" size="small">
        <a-descriptions-item label="分类">{{ record.category_name || '-' }}</a-descriptions-item>
        <a-descriptions-item label="记录人">{{ record.recorder || '-' }}</a-descriptions-item>
        <a-descriptions-item label="记录时间" :span="2">
          {{ formatDateTime(record.create_time) }}
        </a-descriptions-item>
        <a-descriptions-item label="描述信息" :span="2">
          <p class="preview-desc">{{ record.description }}</p>
        </a-descriptions-item>
        <a-descriptions-item label="现场图片" :span="2">
          <a-image v-if="record.image_url" :src="record.image_url" :width="240" :height="180" class="preview-image" />
          <span v-else>-</span>
        </a-descriptions-item>
      </a-descriptions>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
/**
 * 经验预览弹窗(所有用户可见,纯查看不可修改)
 * 直接渲染列表行数据(列表已含描述全文/图片URL/记录人),不发额外请求;
 * 记录维护请使用「编辑」(所有人可用)
 */
import type { ExperienceRecordItem } from '@/types/experience';

interface Props {
  /** 弹窗可见性(v-model:open) */
  open: boolean;
  /** 待预览的记录(列表行数据) */
  record: ExperienceRecordItem | null;
}

interface Emits {
  (e: 'update:open', value: boolean): void;
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

function handleClose() {
  emit('update:open', false);
}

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
</script>

<style scoped lang="scss">
.preview-desc {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-word;
}

.preview-image {
  margin-top: 4px;
}
</style>
