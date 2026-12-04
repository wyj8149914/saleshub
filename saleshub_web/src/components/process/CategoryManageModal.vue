<template>
  <a-modal
    :open="open"
    title="管理分类"
    :footer="null"
    :mask-closable="false"
    width="520px"
    @cancel="emit('update:open', false)"
  >
    <!-- 新增分类 -->
    <a-space :size="8" class="add-row" wrap>
      <a-input
        v-model:value="newName"
        placeholder="输入新分类名称"
        :maxlength="50"
        style="width: 240px"
        @press-enter="handleAdd"
      />
      <a-button type="primary" :loading="adding" @click="handleAdd">新增分类</a-button>
    </a-space>

    <a-table
      class="category-table"
      :columns="columns"
      :data-source="categories"
      :loading="loading"
      :pagination="false"
      bordered
      size="small"
      :row-key="(record: ProcessCategory) => record.category_id"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'category_name'">
          <span :class="{ stopped: record.status === 2 }">{{ record.category_name }}</span>
        </template>

        <template v-else-if="column.key === 'status'">
          <a-tag v-if="record.status === 2" color="red">已停用</a-tag>
          <a-tag v-else color="success">正常</a-tag>
        </template>

        <template v-else-if="column.key === 'action'">
          <a-space :size="0">
            <a-button type="link" size="small" @click="handleMove(record as ProcessCategory, 1)">上移</a-button>
            <a-button type="link" size="small" @click="handleMove(record as ProcessCategory, 2)">下移</a-button>
            <a-button type="link" size="small" @click="openRename(record as ProcessCategory)">编辑</a-button>
            <a-popconfirm
              v-if="record.status === 1"
              title="删除后不可再选,确定删除吗？"
              ok-text="删除"
              cancel-text="取消"
              placement="left"
              @confirm="handleStop(record as ProcessCategory)"
            >
              <a-button type="link" size="small" danger>删除</a-button>
            </a-popconfirm>
          </a-space>
        </template>
      </template>
    </a-table>

    <!-- 改名弹窗 -->
    <a-modal
      :open="renameOpen"
      title="修改分类名称"
      width="380px"
      ok-text="提交"
      cancel-text="取消"
      :confirm-loading="renaming"
      @ok="handleRename"
      @cancel="renameOpen = false"
    >
      <a-input v-model:value="renameValue" placeholder="请输入新名称" :maxlength="50" show-count />
    </a-modal>
  </a-modal>
</template>

<script setup lang="ts">
/**
 * 分类管理弹窗(仅管理员入口)
 * 新增/改名/停用;通过 categoryType 区分管理流程分类(1)或经验分类(2),
 * 停用分类被正常数据(流程/经验记录)引用时后端阻止
 */
import { ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import { processCategoryApi } from '@/api/process';
import { useAuthStore } from '@/stores/auth';
import type { ProcessCategory } from '@/types/process';

interface Props {
  /** 弹窗可见性(v-model:open) */
  open: boolean;
  /** 管理的分类类型:1-流程分类(默认),2-经验分类 */
  categoryType?: number;
}

interface Emits {
  (e: 'update:open', value: boolean): void;
  (e: 'success'): void;
}

const props = withDefaults(defineProps<Props>(), {
  categoryType: 1,
});
const emit = defineEmits<Emits>();

const authStore = useAuthStore();

const columns = [
  { title: '分类名称', dataIndex: 'category_name', key: 'category_name', ellipsis: true },
  { title: '状态', dataIndex: 'status', key: 'status', width: 90, align: 'center' as const },
  { title: '操作', key: 'action', width: 240 },
];

const loading = ref(false);
const categories = ref<ProcessCategory[]>([]);

// ============ 新增 ============
const newName = ref('');
const adding = ref(false);

// ============ 改名 ============
const renameOpen = ref(false);
const renaming = ref(false);
const renameTarget = ref<ProcessCategory | null>(null);
const renameValue = ref('');

/** 拉取本类型的含停用全部分类(仅管理员能打开此弹窗) */
const loadList = async () => {
  const userId = authStore.user?.user_id;
  if (!userId) return;
  loading.value = true;
  try {
    const res = await processCategoryApi.list({ user_id: userId, category_type: props.categoryType });
    categories.value = res.datas.items || [];
  } catch {
    // 错误已由全局拦截器提示
  } finally {
    loading.value = false;
  }
};

/** 新增分类 */
const handleAdd = async () => {
  const name = newName.value.trim();
  if (!name) {
    message.warning('请输入分类名称');
    return;
  }
  const userId = authStore.user?.user_id;
  if (!userId) {
    message.error('用户信息缺失,请重新登录后再试');
    return;
  }
  adding.value = true;
  try {
    await processCategoryApi.create({
      user_id: userId,
      category_name: name,
      category_type: props.categoryType,
    });
    message.success('新增成功');
    newName.value = '';
    loadList();
    emit('success');
  } catch {
    // 重名等错误已由全局拦截器提示
  } finally {
    adding.value = false;
  }
};

/** 打开改名弹窗 */
const openRename = (item: ProcessCategory) => {
  renameTarget.value = item;
  renameValue.value = item.category_name;
  renameOpen.value = true;
};

/** 提交改名 */
const handleRename = async () => {
  const name = renameValue.value.trim();
  if (!name) {
    message.warning('请输入分类名称');
    return;
  }
  const userId = authStore.user?.user_id;
  if (!userId || !renameTarget.value) return;
  renaming.value = true;
  try {
    await processCategoryApi.update({
      user_id: userId,
      category_id: renameTarget.value.category_id,
      category_name: name,
    });
    message.success('修改成功');
    renameOpen.value = false;
    loadList();
    emit('success');
  } catch {
    // 重名等错误已由全局拦截器提示
  } finally {
    renaming.value = false;
  }
};

/** 上移/下移分类(direction: 1-上移,2-下移,与相邻同类型正常分类交换排序号),成功后刷新列表 */
const handleMove = async (item: ProcessCategory, direction: number) => {
  const userId = authStore.user?.user_id;
  if (!userId) return;
  try {
    await processCategoryApi.move({ user_id: userId, category_id: item.category_id, direction });
    loadList();
    emit('success');
  } catch {
    // 已在边界等错误已由全局拦截器提示
  }
};

/** 停用分类(分类下有正常流程时后端阻止) */
const handleStop = async (item: ProcessCategory) => {
  const userId = authStore.user?.user_id;
  if (!userId) return;
  try {
    await processCategoryApi.delete({ user_id: userId, category_id: item.category_id });
    message.success('已停用');
    loadList();
    emit('success');
  } catch {
    // 错误已由全局拦截器提示
  }
};

// 每次打开时刷新列表
watch(
  () => props.open,
  (val) => {
    if (val) {
      newName.value = '';
      loadList();
    }
  },
);
</script>

<style scoped lang="scss">
.add-row {
  margin-bottom: 12px;
}

/* 分类表格:限高滚动,避免分类过多时弹窗被撑高 */
.category-table {
  margin-top: 12px;
  max-height: 360px;
  overflow-y: auto;
}
</style>
