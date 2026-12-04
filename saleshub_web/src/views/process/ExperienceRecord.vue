<template>
  <div class="page">
    <div class="page-head">
      <!-- 第一行:筛选条件与操作按钮 -->
      <a-space :size="12" wrap>
        <a-input
          v-model:value="filterKeyword"
          placeholder="描述信息关键字"
          style="width: 220px"
          allow-clear
          @press-enter="handleSearch"
        />

        <a-button type="primary" @click="handleSearch">查询</a-button>
        <a-button @click="handleReset">重置</a-button>
        <a-button type="primary" @click="openForm(null)">
          <template #icon>
            <PlusOutlined />
          </template>
          新增经验记录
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
      <!-- 分类 tab 切换:全部 + 逐个经验分类(仅正常状态分类) -->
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
        :row-key="(record: ExperienceRecordItem) => record.experience_id"
        :scroll="{ x: 'max-content' }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'category_name'">
            {{ record.category_name || '-' }}
          </template>

          <template v-else-if="column.key === 'description'">
            <a-tooltip :title="record.description">
              <span class="desc-cell">{{ record.description }}</span>
            </a-tooltip>
          </template>

          <template v-else-if="column.key === 'image'">
            <a-image v-if="record.image_url" :src="record.image_url" :width="56" :height="42" class="record-image" />
            <span v-else>-</span>
          </template>

          <template v-else-if="column.key === 'recorder'">
            {{ record.recorder || '-' }}
          </template>

          <template v-else-if="column.key === 'create_time'">
            {{ formatDateTime(record.create_time) }}
          </template>

          <template v-else-if="column.key === 'action'">
            <!-- 预览:只读弹窗,所有人可见;经验记录所有人可增删改 -->
            <a-button type="link" size="small" @click="openPreview(record as ExperienceRecordItem)">预览</a-button>
            <a-button type="link" size="small" @click="openForm(record as ExperienceRecordItem)">编辑</a-button>
            <a-popconfirm
              title="确定删除该经验记录吗？"
              ok-text="删除"
              cancel-text="取消"
              placement="left"
              @confirm="handleDelete(record as ExperienceRecordItem)"
            >
              <a-button type="link" size="small" danger>删除</a-button>
            </a-popconfirm>
          </template>
        </template>
      </a-table>
    </a-card>

    <!-- 新增/编辑经验记录弹窗 -->
    <ExperienceFormModal v-model:open="formOpen" :record="editingRecord" :categories="categories" @success="loadList" />
    <!-- 经验预览弹窗(只读,所有人可见) -->
    <ExperiencePreviewModal v-model:open="previewOpen" :record="previewRecord" />
    <!-- 经验分类管理弹窗(仅管理员入口) -->
    <CategoryManageModal v-model:open="categoryModalOpen" :category-type="2" @success="loadCategories" />
  </div>
</template>

<script setup lang="ts">
/**
 * 经验记录页:流程管理下的经验沉淀列表,表格样式与流程预览页一致
 * - 筛选:经验分类 tab/描述关键字;记录人、记录时间由后端自动记录
 * - 所有人可新增/编辑/删除经验记录;分类维护仅管理员
 */
import { computed, onMounted, ref } from 'vue';
import { message } from 'ant-design-vue';
import { PlusOutlined, AppstoreOutlined } from '@ant-design/icons-vue';
import { experienceApi } from '@/api/experience';
import { processCategoryApi } from '@/api/process';
import { CATEGORY_TYPE_EXPERIENCE } from '@/constants/category';
import { useAuthStore } from '@/stores/auth';
import type { ExperienceRecordItem } from '@/types/experience';
import type { ProcessCategory } from '@/types/process';
import ExperienceFormModal from '@/components/process/ExperienceFormModal.vue';
import ExperiencePreviewModal from '@/components/process/ExperiencePreviewModal.vue';
import CategoryManageModal from '@/components/process/CategoryManageModal.vue';

const authStore = useAuthStore();
const isAdmin = computed(() => authStore.isAdmin);

const columns = [
  { title: '分类', dataIndex: 'category_name', key: 'category_name', width: 140 },
  {
    title: '描述信息',
    dataIndex: 'description',
    key: 'description',
    width: 320,
    ellipsis: true,
  },
  { title: '图片', key: 'image', width: 100, align: 'center' as const },
  { title: '记录人', dataIndex: 'recorder', key: 'recorder', width: 110 },
  { title: '记录时间', dataIndex: 'create_time', key: 'create_time', width: 180 },
  { title: '操作', key: 'action', width: 200, fixed: 'right' as const },
];

// ============ 分类状态 ============
/** 经验分类 tab 数据源(仅正常状态的经验分类) */
const categories = ref<ProcessCategory[]>([]);

/** 分类 tab 的 activeKey('all'-全部),与 filterCategoryId 双向同步 */
const categoryTabKey = computed<string>({
  get: () => filterCategoryId.value ?? 'all',
  set: (key) => {
    filterCategoryId.value = key === 'all' ? undefined : key;
  },
});

/** 加载经验分类下拉选项(只取正常状态,列表筛选与新增记录共用) */
const loadCategories = async () => {
  try {
    const res = await processCategoryApi.list({ category_type: CATEGORY_TYPE_EXPERIENCE });
    categories.value = res.datas.items || [];
  } catch {
    // 错误已由全局拦截器提示
  }
};

// ============ 列表状态 ============
const loading = ref(false);
const records = ref<ExperienceRecordItem[]>([]);
const pageIndex = ref(1);
const pageSize = ref(10);
const total = ref(0);
const filterCategoryId = ref<string | undefined>(undefined);
const filterKeyword = ref('');

/** 加载经验记录列表(筛选/翻页共用) */
const loadList = async () => {
  loading.value = true;
  try {
    const res = await experienceApi.list({
      pageIndex: pageIndex.value,
      pageSize: pageSize.value,
      category_id: filterCategoryId.value,
      keyword: filterKeyword.value.trim() || undefined,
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
  pageIndex.value = 1;
  loadList();
};

const handlePageChange = (page: number, size: number) => {
  pageIndex.value = page;
  pageSize.value = size;
  loadList();
};

// ============ 记录维护 ============
const formOpen = ref(false);
/** 编辑目标(列表行,弹窗取标识与回填字段) */
const editingRecord = ref<ExperienceRecordItem | null>(null);

/** 打开新增(传 null)/编辑记录弹窗 */
const openForm = (record: ExperienceRecordItem | null) => {
  editingRecord.value = record;
  formOpen.value = true;
};

// ============ 预览弹窗(只读,所有人) ============
const previewOpen = ref(false);
const previewRecord = ref<ExperienceRecordItem | null>(null);

const openPreview = (record: ExperienceRecordItem) => {
  previewRecord.value = record;
  previewOpen.value = true;
};

/**
 * 删除经验记录:popconfirm 二次确认 → 调接口 → 成功后刷新列表
 * 若当前页删除最后一条且不在第一页,自动回退一页,避免看到空页
 */
const handleDelete = async (record: ExperienceRecordItem) => {
  const userId = authStore.user?.user_id;
  if (!userId) return;
  try {
    await experienceApi.delete({ user_id: userId, experience_id: record.experience_id });
    message.success('已删除');
    if (records.value.length === 1 && pageIndex.value > 1) {
      pageIndex.value -= 1;
    }
    loadList();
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

/* 头部布局:筛选条件与操作按钮一行 */
.page-head {
  display: flex;
  align-items: flex-start;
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

/* 说明单元格:单行省略,悬浮 tooltip 看全文 */
.desc-cell {
  display: inline-block;
  max-width: 100%;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  vertical-align: bottom;
}

.record-image {
  margin-top: 4px;
}
</style>
