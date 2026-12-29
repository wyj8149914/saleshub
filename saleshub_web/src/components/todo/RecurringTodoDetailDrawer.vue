<template>
  <a-drawer
    :open="open"
    title="周期待办详情"
    width="720"
    :mask-closable="true"
    @close="emit('update:open', false)"
  >
    <a-spin :spinning="loading">
      <template v-if="detail">
        <!-- 头部操作:停用/启用(popconfirm)/编辑 -->
        <div class="action-bar">
          <a-space>
            <a-popconfirm
              :title="
                detail.is_enabled === RecurringEnabled.ENABLED
                  ? '停用后将暂停自动生成,已生成的待办保留,确认停用吗?'
                  : '启用后若已错过本周期,下次扫描会自动补上当前周期待办,确认启用吗?'
              "
              ok-text="确认"
              cancel-text="取消"
              @confirm="handleSetEnabled"
            >
              <a-button
                :type="detail.is_enabled === RecurringEnabled.ENABLED ? 'default' : 'primary'"
                :danger="detail.is_enabled === RecurringEnabled.ENABLED"
              >
                {{ detail.is_enabled === RecurringEnabled.ENABLED ? '停用' : '启用' }}
              </a-button>
            </a-popconfirm>
            <a-button @click="emit('edit', detail.recurring_id)">编辑</a-button>
          </a-space>
        </div>

        <!-- 基本信息 -->
        <a-descriptions title="基本信息" :column="2" size="small" bordered>
          <a-descriptions-item label="事项名称" :span="2">{{ detail.title }}</a-descriptions-item>
          <a-descriptions-item label="待办类型">{{ detail.type_name || '-' }}</a-descriptions-item>
          <a-descriptions-item label="生成周期">
            <a-tag :color="RECURRING_CYCLE_COLORS[detail.cycle_type]">
              {{ RECURRING_CYCLE_LABELS[detail.cycle_type] || '-' }}
            </a-tag>
          </a-descriptions-item>
          <a-descriptions-item label="重要程度">
            <a-tag :color="PRIORITY_COLORS[detail.priority]">
              {{ TODO_PRIORITY_LABELS[detail.priority] || '-' }}
            </a-tag>
          </a-descriptions-item>
          <a-descriptions-item label="启用状态">
            <a-tag :color="detail.is_enabled === RecurringEnabled.ENABLED ? 'green' : 'default'">
              {{ detail.is_enabled === RecurringEnabled.ENABLED ? '启用中' : '已停用' }}
            </a-tag>
          </a-descriptions-item>
          <a-descriptions-item label="下次生成日期">{{ detail.next_generate_date }}</a-descriptions-item>
          <a-descriptions-item label="创建人">{{ userName(detail.user_id) }}</a-descriptions-item>
          <a-descriptions-item label="创建时间">{{ formatDateTime(detail.create_time) }}</a-descriptions-item>
          <a-descriptions-item label="更新时间">{{ formatDateTime(detail.update_time) }}</a-descriptions-item>
          <a-descriptions-item label="执行人" :span="2">
            <template v-if="detail.executors.length > 0">
              <a-tag v-for="e in detail.executors" :key="e.user_id" color="blue">
                {{ userName(e.user_id) }}
              </a-tag>
            </template>
            <span v-else>-</span>
          </a-descriptions-item>
          <a-descriptions-item label="备注" :span="2">{{ detail.remark || '-' }}</a-descriptions-item>
        </a-descriptions>

        <!-- 已生成实例列表(最近 50 条) -->
        <div class="section-gap">
          <a-divider style="margin: 8px 0">
            <span class="section-title">已生成待办({{ detail.instance_total }})</span>
          </a-divider>
          <a-table
            :columns="instanceColumns"
            :data-source="detail.instances"
            :pagination="false"
            bordered
            size="small"
            :row-key="(record: RecurringInstance) => record.todo_id"
            :scroll="{ x: 'max-content' }"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'title'">
                {{ (record as RecurringInstance).title }}
              </template>
              <template v-else-if="column.key === 'deadline'">
                {{ (record as RecurringInstance).deadline }}
              </template>
              <template v-else-if="column.key === 'is_completed'">
                <a-tag :color="(record as RecurringInstance).is_completed === TodoCompleted.YES ? 'green' : 'orange'">
                  {{ (record as RecurringInstance).is_completed === TodoCompleted.YES ? '已完成' : '未完成' }}
                </a-tag>
              </template>
              <template v-else-if="column.key === 'create_time'">
                {{ formatDatePart((record as RecurringInstance).create_time) }}
              </template>
            </template>
          </a-table>
        </div>
      </template>
    </a-spin>
  </a-drawer>
</template>

<script setup lang="ts">
/**
 * 周期待办模板详情抽屉
 * 展示模板全部字段、执行人(姓名由父级传入的用户映射翻译)与已生成实例列表;
 * 操作行提供停用/启用(popconfirm 二次确认)与编辑入口(编辑由父级打开表单弹窗)
 */
import dayjs from 'dayjs';
import { ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import { recurringTodoApi } from '@/api/recurringTodo';
import { useAuthStore } from '@/stores/auth';
import {
  RECURRING_CYCLE_COLORS,
  RECURRING_CYCLE_LABELS,
  RecurringEnabled,
} from '@/types/recurringTodo';
import type { RecurringInstance, RecurringTodoDetail } from '@/types/recurringTodo';
import { TODO_PRIORITY_LABELS, TodoCompleted } from '@/types/todo';

interface Props {
  /** 抽屉可见性(v-model:open) */
  open: boolean;
  /** 周期模板 ID */
  recurringId: string;
  /** 用户 ID → 姓名映射(父级提供,找不到时降级显示 ID 前 8 位) */
  userNameMap?: Record<string, string>;
}

interface Emits {
  (e: 'update:open', value: boolean): void;
  (e: 'success'): void;
  (e: 'edit', recurringId: string): void;
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();
const authStore = useAuthStore();

const loading = ref(false);
const detail = ref<RecurringTodoDetail | null>(null);

/** 重要程度标签颜色:1-红(紧急) 2-橙 3-蓝 4-灰 */
const PRIORITY_COLORS: Record<number, string> = {
  1: 'red',
  2: 'orange',
  3: 'blue',
  4: 'default',
};

/** 实例列表列定义 */
const instanceColumns = [
  { title: '待办标题', dataIndex: 'title', key: 'title', width: 220, ellipsis: true },
  { title: '截止日期', key: 'deadline', width: 110 },
  { title: '完成状态', key: 'is_completed', width: 90 },
  { title: '生成日期', key: 'create_time', width: 110 },
];

/** 用户 ID 翻译姓名,映射缺失时降级为 ID 前 8 位 */
const userName = (userId: string): string => props.userNameMap?.[userId] || userId.slice(0, 8);

/** 时间格式化为本地日期时间 */
const formatDateTime = (date: string | null): string => {
  if (!date) return '-';
  return dayjs(date).format('YYYY/MM/DD HH:mm');
};

/** 创建时间仅展示日期部分 */
const formatDatePart = (date: string | null): string => {
  if (!date) return '-';
  return date.slice(0, 10);
};

/** 停用/启用:popconfirm 确认后调接口并刷新详情与列表 */
const handleSetEnabled = async () => {
  if (!detail.value) return;
  const target =
    detail.value.is_enabled === RecurringEnabled.ENABLED ? RecurringEnabled.DISABLED : RecurringEnabled.ENABLED;
  const userId = authStore.user?.user_id ?? '';
  try {
    const res = await recurringTodoApi.setEnabled({
      user_id: userId,
      recurring_id: detail.value.recurring_id,
      is_enabled: target,
    });
    if (res.result === 0) {
      message.success(target === RecurringEnabled.ENABLED ? '已启用' : '已停用');
      emit('success');
      loadDetail();
    }
  } catch {
    // 失败已由全局拦截器提示
  }
};

/** 加载模板详情 */
const loadDetail = async () => {
  loading.value = true;
  const userId = authStore.user?.user_id ?? '';
  try {
    const res = await recurringTodoApi.detail({ user_id: userId, recurring_id: props.recurringId });
    detail.value = res.datas;
  } catch {
    detail.value = null;
  } finally {
    loading.value = false;
  }
};

watch(
  () => [props.open, props.recurringId],
  ([open]) => {
    if (open && props.recurringId) {
      detail.value = null;
      loadDetail();
    }
  },
);

// 详情数据可能在父级操作(编辑/停用启用)后变化,父级 success 时刷新
defineExpose({ loadDetail });
</script>

<style scoped lang="scss">
.action-bar {
  margin-bottom: 16px;
}

.section-gap {
  margin-top: 16px;
}

.section-title {
  font-size: 14px;
  font-weight: 500;
  color: #52525b;
}
</style>
