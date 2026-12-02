<template>
  <a-modal
    :open="open"
    :title="isEditMode ? '编辑节点' : '新增节点'"
    :confirm-loading="loading"
    :mask-closable="false"
    width="560px"
    ok-text="提交"
    cancel-text="取消"
    @ok="handleSubmit"
    @cancel="emit('update:open', false)"
  >
    <a-form ref="formRef" :model="form" layout="vertical">
      <a-form-item label="节点名称" name="node_name" :rules="[{ required: true, message: '请输入节点名称' }]">
        <a-input v-model:value="form.node_name" placeholder="请输入节点名称" :maxlength="100" show-count />
      </a-form-item>
      <a-form-item label="说明文字" name="description">
        <a-textarea
          v-model:value="form.description"
          placeholder="选填,补充图片放不下的细节(尺寸、注意事项等)"
          :maxlength="1000"
          :rows="3"
          show-count
        />
      </a-form-item>
      <a-form-item label="参考图片">
        <div class="image-list">
          <div v-for="(img, index) in imageItems" :key="img.relationId" class="image-item">
            <a-image :src="img.url" :width="96" :height="96" style="object-fit: cover" />
            <a-button type="link" danger size="small" class="image-remove" @click="removeImage(index)"> 移除 </a-button>
          </div>
          <a-upload accept="image/*" :show-upload-list="false" :custom-request="handleUpload" :disabled="uploading">
            <a-button :loading="uploading">
              <template #icon>
                <PlusOutlined />
              </template>
              {{ uploading ? '上传中…' : '添加图片' }}
            </a-button>
          </a-upload>
        </div>
        <p class="image-tip">最多 20 张,按上传顺序展示</p>
      </a-form-item>
    </a-form>
  </a-modal>
</template>

<script setup lang="ts">
/**
 * 新增/编辑流程节点弹窗
 * 名称必填,说明与参考图片选填;
 * 图片先上传文件接口拿 relation_id 再随表单提交,预览用返回的 URL
 */
import { computed, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import { PlusOutlined } from '@ant-design/icons-vue';
import { processApi } from '@/api/process';
import { uploadImage } from '@/utils/upload';
import { useAuthStore } from '@/stores/auth';
import type { ProcessNodeItem } from '@/types/process';

interface Props {
  /** 弹窗可见性(v-model:open) */
  open: boolean;
  /** 编辑目标节点,不传为新增 */
  node?: ProcessNodeItem | null;
  /** 新增时所属流程 ID */
  processId?: string | null;
}

interface Emits {
  (e: 'update:open', value: boolean): void;
  (e: 'success'): void;
}

/** 已选图片项:relation_id 用于提交,URL 用于预览 */
interface ImageItem {
  relationId: string;
  url: string;
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const authStore = useAuthStore();

const isEditMode = computed(() => !!props.node);

const formRef = ref();
const loading = ref(false);
const uploading = ref(false);
const form = ref({
  node_name: '',
  description: '',
});
/** 已选图片(含编辑回填的已有图片) */
const imageItems = ref<ImageItem[]>([]);

/** 上传单张图片:拿到 relation_id 与预览 URL 后加入列表 */
const handleUpload = async (options: { file: File }) => {
  if (imageItems.value.length >= 20) {
    message.warning('最多上传20张图片');
    return;
  }
  uploading.value = true;
  try {
    const result = await uploadImage(options.file);
    imageItems.value.push({ relationId: result.relationId, url: result.url });
  } catch {
    // 错误已由 uploadImage 提示
  } finally {
    uploading.value = false;
  }
};

/** 移除一张已选图片 */
const removeImage = (index: number) => {
  imageItems.value.splice(index, 1);
};

const handleSubmit = async () => {
  try {
    await formRef.value?.validate();
  } catch {
    return;
  }

  const userId = authStore.user?.user_id;
  if (!userId) {
    message.error('用户信息缺失,请重新登录后再试');
    return;
  }

  const images = imageItems.value.map((item) => item.relationId);
  loading.value = true;
  try {
    if (isEditMode.value && props.node) {
      // 编辑:description 始终传(空串表示清空说明),images 传 null 表示未改动
      const imagesPayload = didImagesChange() ? images : undefined;
      await processApi.updateNode({
        user_id: userId,
        node_id: props.node.node_id,
        node_name: form.value.node_name.trim(),
        description: form.value.description,
        images: imagesPayload,
      });
      message.success('修改成功');
    } else {
      await processApi.createNode({
        user_id: userId,
        process_id: props.processId!,
        node_name: form.value.node_name.trim(),
        description: form.value.description || undefined,
        images: images.length > 0 ? images : undefined,
      });
      message.success('创建成功');
    }
    emit('update:open', false);
    emit('success');
  } catch {
    // 失败已由全局拦截器提示
  } finally {
    loading.value = false;
  }
};

/**
 * 判断图片列表相对打开时是否发生变化
 * 未变化时编辑提交不携带 images,避免后端误判为整体替换
 */
const didImagesChange = (): boolean => {
  if (!props.node) return true;
  const original = props.node.images ?? [];
  const current = imageItems.value.map((item) => item.relationId);
  if (original.length !== current.length) return true;
  return original.some((id, index) => id !== current[index]);
};

// 每次打开时初始化:编辑回填(含已有图片),新增重置
watch(
  () => props.open,
  (val) => {
    if (val) {
      form.value = {
        node_name: props.node?.node_name || '',
        description: props.node?.description || '',
      };
      imageItems.value = (props.node?.images ?? []).map((relationId, index) => ({
        relationId,
        url: props.node?.image_urls?.[index] || '',
      }));
      formRef.value?.clearValidate();
    }
  },
);
</script>

<style scoped lang="scss">
.image-list {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: flex-start;
}

.image-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}

.image-tip {
  margin-top: 8px;
  margin-bottom: 0;
  font-size: 12px;
  color: #999;
}
</style>
