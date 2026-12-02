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

    <a-list :data-source="categories" :loading="loading" size="small" class="category-list">
      <template #renderItem="{ item }">
        <div class="category-row">
          <span class="category-name" :class="{ stopped: item.status === 2 }">
            {{ item.category_name }}
          </span>
          <a-tag v-if="item.status === 2" color="red">已停用</a-tag>
          <a-space :size="4" class="category-actions">
            <a-button type="link" size="small" @click="openRename(item)">改名</a-button>
            <a-popconfirm
              v-if="item.status === 1"
              title="停用后流程列表中不可再选,确定停用吗？"
              ok-text="停用"
              cancel-text="取消"
              @confirm="handleStop(item)"
            >
              <a-button type="link" danger size="small">停用</a-button>
            </a-popconfirm>
            <a-button v-else type="link" size="small" @click="handleRestore(item)">恢复</a-button>
          </a-space>
        </div>
      </template>
    </a-list>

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
 * 流程分类管理弹窗(仅管理员入口)
 * 新增/改名/停用/恢复;停用分类被正常流程引用时后端阻止
 */
import { ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import { processCategoryApi } from '@/api/process';
import { useAuthStore } from '@/stores/auth';
import type { ProcessCategory } from '@/types/process';

interface Props {
  /** 弹窗可见性(v-model:open) */
  open: boolean;
}

interface Emits {
  (e: 'update:open', value: boolean): void;
  (e: 'success'): void;
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const authStore = useAuthStore();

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

/** 拉取含停用的全部分类(仅管理员能打开此弹窗) */
const loadList = async () => {
  const userId = authStore.user?.user_id;
  if (!userId) return;
  loading.value = true;
  try {
    const res = await processCategoryApi.list({ user_id: userId, include_stopped: 1 });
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
    await processCategoryApi.create({ user_id: userId, category_name: name });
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

/** 恢复已停用分类 */
const handleRestore = async (item: ProcessCategory) => {
  const userId = authStore.user?.user_id;
  if (!userId) return;
  try {
    await processCategoryApi.restore({ user_id: userId, category_id: item.category_id });
    message.success('已恢复');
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

.category-list {
  max-height: 360px;
  overflow-y: auto;
}

.category-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 0;
}

.category-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;

  &.stopped {
    color: #999;
    text-decoration: line-through;
  }
}

.category-actions {
  flex-shrink: 0;
}
</style>
