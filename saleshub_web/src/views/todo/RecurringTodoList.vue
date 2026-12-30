<template>
  <div class="page">
    <div class="page-head">
      <a-space :size="12" wrap>
        <a-select
          v-model:value="filterCycle"
          placeholder="生成周期"
          allow-clear
          style="width: 110px"
          :options="cycleOptions"
          @change="handleSearch"
        />

        <a-select
          v-model:value="filterTypeId"
          placeholder="待办类型"
          allow-clear
          style="width: 130px"
          :options="typeOptions"
          @change="handleSearch"
        />

        <a-select
          v-model:value="filterEnabled"
          placeholder="启用状态"
          allow-clear
          style="width: 110px"
          :options="enabledOptions"
          @change="handleSearch"
        />

        <a-input
          v-model:value="filterKeyword"
          placeholder="事项名称关键字"
          style="width: 180px"
          allow-clear
          @press-enter="handleSearch"
        />

        <a-button type="primary" @click="handleSearch">查询</a-button>
        <a-button @click="handleReset">重置</a-button>
        <a-button type="primary" @click="openForm(null)">
          <template #icon>
            <PlusOutlined />
          </template>
          新建周期待办
        </a-button>
      </a-space>
    </div>

    <a-card :bordered="false" class="table-card">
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
        :row-key="(record: RecurringTodoRow) => record.recurring_id"
        :scroll="{ x: 'max-content' }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'title'">
            {{ (record as RecurringTodoRow).title }}
          </template>

          <template v-else-if="column.key === 'type_name'">
            {{ (record as RecurringTodoRow).type_name || '-' }}
          </template>

          <template v-else-if="column.key === 'cycle_type'">
            <a-tag :color="RECURRING_CYCLE_COLORS[(record as RecurringTodoRow).cycle_type]">
              {{ RECURRING_CYCLE_LABELS[(record as RecurringTodoRow).cycle_type] || '-' }}
            </a-tag>
          </template>

          <template v-else-if="column.key === 'priority'">
            <a-tag :color="PRIORITY_COLORS[(record as RecurringTodoRow).priority]">
              {{ TODO_PRIORITY_LABELS[(record as RecurringTodoRow).priority] || '-' }}
            </a-tag>
          </template>

          <template v-else-if="column.key === 'executors'">
            <template v-if="(record as RecurringTodoRow).executors.length > 0">
              <a-tag
                v-for="e in (record as RecurringTodoRow).executors"
                :key="e.user_id"
                color="blue"
                class="executor-tag"
              >
                {{ userName(e.user_id) }}
              </a-tag>
            </template>
            <span v-else>-</span>
          </template>

          <template v-else-if="column.key === 'is_enabled'">
            <a-tag :color="(record as RecurringTodoRow).is_enabled === RecurringEnabled.ENABLED ? 'green' : 'default'">
              {{ (record as RecurringTodoRow).is_enabled === RecurringEnabled.ENABLED ? '启用中' : '已停用' }}
            </a-tag>
          </template>

          <template v-else-if="column.key === 'create_time'">
            {{ formatDatePart((record as RecurringTodoRow).create_time) }}
          </template>

          <template v-else-if="column.key === 'action'">
            <a-space :size="0">
              <a-button type="link" size="small" @click="openDetail(record as RecurringTodoRow)">详情</a-button>
              <!-- 停用/启用:popconfirm 二次确认,停用暂停生成可恢复 -->
              <a-popconfirm
                :title="
                  (record as RecurringTodoRow).is_enabled === RecurringEnabled.ENABLED
                    ? '停用后将暂停自动生成,已生成的待办保留,确认停用吗?'
                    : '启用后下次扫描会自动补上当前周期待办,确认启用吗?'
                "
                ok-text="确认"
                cancel-text="取消"
                @confirm="handleSetEnabled(record as RecurringTodoRow)"
              >
                <a-button
                  type="link"
                  size="small"
                  :danger="(record as RecurringTodoRow).is_enabled === RecurringEnabled.ENABLED"
                >
                  {{ (record as RecurringTodoRow).is_enabled === RecurringEnabled.ENABLED ? '停用' : '启用' }}
                </a-button>
              </a-popconfirm>
              <a-button type="link" size="small" @click="openForm(record as RecurringTodoRow)">编辑</a-button>
              <!-- 删除:popconfirm 明示后果(停止未来生成,已生成实例保留) -->
              <a-popconfirm
                title="删除后停止自动生成,已生成的待办保留,确认删除吗?"
                ok-text="删除"
                cancel-text="取消"
                placement="left"
                @confirm="handleDelete(record as RecurringTodoRow)"
              >
                <a-button type="link" size="small" danger>删除</a-button>
              </a-popconfirm>
            </a-space>
          </template>
        </template>
      </a-table>
    </a-card>

    <!-- 新建/修改弹窗 -->
    <RecurringTodoFormModal
      v-model:open="formOpen"
      :recurring="formTarget"
      :user-options="userOptions"
      @success="loadList"
    />

    <!-- 详情抽屉(纯展示) -->
    <RecurringTodoDetailDrawer
      ref="detailDrawerRef"
      v-model:open="detailOpen"
      :recurring-id="detailId"
      :user-name-map="userNameMap"
    />
  </div>
</template>

<script setup lang="ts">
/**
 * 周期待办列表页(仅管理员):周期模板管理
 * 分页查询 + 筛选(生成周期/待办类型/启用状态/关键字);
 * 入口:新建/编辑(弹窗)、详情(抽屉,纯展示)、停用/启用(popconfirm)、删除(popconfirm 软删除)
 * 生成的待办实例在「待办事项」列表中查看与处理,本页只管理模板
 */
import { onMounted, ref } from 'vue';
import { message } from 'ant-design-vue';
import { PlusOutlined } from '@ant-design/icons-vue';
import { recurringTodoApi } from '@/api/recurringTodo';
import { todoTypeApi } from '@/api/todo';
import { userApi } from '@/api/user';
import { useAuthStore } from '@/stores/auth';
import { RECURRING_CYCLE_COLORS, RECURRING_CYCLE_LABELS, RecurringEnabled } from '@/types/recurringTodo';
import type { RecurringListQuery, RecurringTodo as RecurringTodoRow } from '@/types/recurringTodo';
import { TODO_PRIORITY_LABELS, TodoPriority } from '@/types/todo';
import type { TodoType } from '@/types/todo';
import RecurringTodoFormModal from '@/components/todo/RecurringTodoFormModal.vue';
import RecurringTodoDetailDrawer from '@/components/todo/RecurringTodoDetailDrawer.vue';

const authStore = useAuthStore();

/** 重要程度标签颜色:1-红(紧急) 2-橙 3-蓝 4-灰 */
const PRIORITY_COLORS: Record<number, string> = {
  [TodoPriority.IMPORTANT_URGENT]: 'red',
  [TodoPriority.IMPORTANT_NOT_URGENT]: 'orange',
  [TodoPriority.NOT_IMPORTANT_URGENT]: 'blue',
  [TodoPriority.NOT_IMPORTANT_NOT_URGENT]: 'default',
};

const columns = [
  { title: '事项名称', dataIndex: 'title', key: 'title', width: 180, fixed: 'left' as const, ellipsis: true },
  { title: '类型', dataIndex: 'type_name', key: 'type_name', width: 110 },
  { title: '周期', key: 'cycle_type', width: 90 },
  { title: '重要程度', key: 'priority', width: 110 },
  { title: '执行人', key: 'executors', width: 180 },
  { title: '下次生成日期', dataIndex: 'next_generate_date', key: 'next_generate_date', width: 120 },
  { title: '启用状态', key: 'is_enabled', width: 90 },
  { title: '创建日期', key: 'create_time', width: 110 },
  { title: '操作', key: 'action', width: 200, fixed: 'right' as const },
];

// ============ 列表状态 ============
const loading = ref(false);
const records = ref<RecurringTodoRow[]>([]);
const pageIndex = ref(1);
const pageSize = ref(10);
const total = ref(0);

// ============ 筛选状态 ============
const filterCycle = ref<number | undefined>(undefined);
const filterTypeId = ref<string | undefined>(undefined);
const filterEnabled = ref<number | undefined>(undefined);
const filterKeyword = ref('');

// 筛选下拉选项(由枚举 label map 生成)
const cycleOptions = Object.entries(RECURRING_CYCLE_LABELS).map(([value, label]) => ({
  label,
  value: Number(value),
}));
const enabledOptions = [
  { label: '启用中', value: RecurringEnabled.ENABLED },
  { label: '已停用', value: RecurringEnabled.DISABLED },
];

// ============ 待办类型选项(筛选) ============
const typeOptions = ref<{ label: string; value: string }[]>([]);

/** 加载待办类型选项(筛选下拉使用) */
const loadTypes = async () => {
  try {
    const res = await todoTypeApi.list();
    typeOptions.value = (res.datas.items || []).map((t: TodoType) => ({
      label: t.type_name,
      value: t.type_id,
    }));
  } catch {
    typeOptions.value = [];
  }
};

// ============ 用户缓存(进入页面查询一次,列表翻译/编辑共用) ============
const userNameMap = ref<Record<string, string>>({});
/** 全量用户下拉选项,传给表单弹窗的执行人选择器,避免重复请求 */
const userOptions = ref<{ label: string; value: string }[]>([]);

/** 拉取用户列表建立缓存:user_id → 姓名 映射 + 下拉选项(接口仅返回 user_id,姓名由前端映射) */
const loadUserMap = async () => {
  try {
    const res = await userApi.listUsers({ pageIndex: 1, pageSize: 500 });
    const map: Record<string, string> = {};
    const options: { label: string; value: string }[] = [];
    for (const user of res.datas.items || []) {
      const label = `${user.name} (${user.username})`;
      map[user.user_id] = label;
      options.push({ label, value: user.user_id });
    }
    userNameMap.value = map;
    userOptions.value = options;
  } catch {
    userNameMap.value = {};
    userOptions.value = [];
  }
};

/** 用户 ID 翻译姓名,映射缺失时降级为 ID 前 8 位 */
const userName = (userId: string): string => userNameMap.value[userId] || userId.slice(0, 8);

/** 加载模板列表(服务端分页);翻页/筛选/刷新共用 */
const loadList = async () => {
  const userId = authStore.user?.user_id ?? '';
  loading.value = true;
  try {
    const query: RecurringListQuery = {
      pageIndex: pageIndex.value,
      pageSize: pageSize.value,
      user_id: userId,
    };
    if (filterCycle.value !== undefined) {
      query.cycle_type = filterCycle.value;
    }
    if (filterTypeId.value !== undefined) {
      query.type_id = filterTypeId.value;
    }
    if (filterEnabled.value !== undefined) {
      query.is_enabled = filterEnabled.value;
    }
    const keyword = filterKeyword.value.trim();
    if (keyword) {
      query.keyword = keyword;
    }

    const res = await recurringTodoApi.list(query);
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
  filterCycle.value = undefined;
  filterTypeId.value = undefined;
  filterEnabled.value = undefined;
  filterKeyword.value = '';
  pageIndex.value = 1;
  loadList();
};

const handlePageChange = (page: number, size: number) => {
  pageIndex.value = page;
  pageSize.value = size;
  loadList();
};

// ============ 新建/编辑弹窗 ============
const formOpen = ref(false);
/** 编辑目标列表行,null 表示新建 */
const formTarget = ref<RecurringTodoRow | null>(null);

const openForm = (record: RecurringTodoRow | null) => {
  formTarget.value = record;
  formOpen.value = true;
};

// ============ 详情抽屉 ============
const detailOpen = ref(false);
const detailId = ref('');
const detailDrawerRef = ref<InstanceType<typeof RecurringTodoDetailDrawer>>();

const openDetail = (record: RecurringTodoRow) => {
  detailId.value = record.recurring_id;
  detailOpen.value = true;
};

/**
 * 停用/启用:popconfirm 确认后调接口刷新列表;
 * 详情抽屉开着同一条模板时同步刷新抽屉内容
 */
const handleSetEnabled = async (record: RecurringTodoRow) => {
  const target = record.is_enabled === RecurringEnabled.ENABLED ? RecurringEnabled.DISABLED : RecurringEnabled.ENABLED;
  const userId = authStore.user?.user_id ?? '';
  try {
    const res = await recurringTodoApi.setEnabled({
      user_id: userId,
      recurring_id: record.recurring_id,
      is_enabled: target,
    });
    if (res.result === 0) {
      message.success(target === RecurringEnabled.ENABLED ? '已启用' : '已停用');
      loadList();
      if (detailOpen.value && detailId.value === record.recurring_id) {
        detailDrawerRef.value?.loadDetail();
      }
    }
  } catch {
    // 失败已由全局拦截器提示
  }
};

/**
 * 删除模板:popconfirm 二次确认 → 调接口 → 成功后刷新列表
 * 若当前页删至最后一条且不在第一页,自动回退一页,避免看到空页
 */
const handleDelete = async (record: RecurringTodoRow) => {
  const userId = authStore.user?.user_id ?? '';
  try {
    await recurringTodoApi.delete({ user_id: userId, recurring_id: record.recurring_id });
    message.success('删除成功,已生成的待办保留');
    if (records.value.length === 1 && pageIndex.value > 1) {
      pageIndex.value -= 1;
    }
    loadList();
  } catch {
    // 错误已由全局拦截器提示
  }
};

/** 创建时间仅展示日期部分 */
const formatDatePart = (date: string | null): string => {
  if (!date) return '-';
  return date.slice(0, 10);
};

onMounted(() => {
  loadList();
  loadTypes();
  loadUserMap();
});
</script>

<style scoped lang="scss">
.page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

/* 头部布局:筛选条件与操作按钮 */
.page-head {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
}

.executor-tag {
  margin-bottom: 4px;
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
