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
        <div class="image-area">
          <template v-if="imageUrl">
            <a-image :src="imageUrl" :width="120" :height="90" style="object-fit: cover" />
            <a-space :size="8" class="image-actions">
              <a-upload accept="image/*" :show-upload-list="false" :custom-request="handleUpload" :disabled="uploading">
                <a-button size="small" :loading="uploading">重新上传</a-button>
              </a-upload>
              <a-button size="small" danger @click="removeImage">移除</a-button>
            </a-space>
          </template>
          <a-upload
            v-else
            accept="image/*"
            :show-upload-list="false"
            :custom-request="handleUpload"
            :disabled="uploading"
          >
            <a-button :loading="uploading">
              <template #icon>
                <PlusOutlined />
              </template>
              {{ uploading ? '上传中…' : '上传图片' }}
            </a-button>
          </a-upload>
        </div>
        <p class="image-tip">仅支持一张参考图片,重复上传将替换已有图片</p>
      </a-form-item>
    </a-form>
  </a-modal>
</template>

<script setup lang="ts">
/**
 * 新增/编辑流程节点弹窗
 * 名称必填,说明与参考图片(单张)选填;
 * 图片先上传文件接口拿 relation_id 再随表单提交,预览用返回的 URL
 */
import { computed, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import { PlusOutlined } from '@ant-design/icons-vue';
import type { UploadRequestOption } from 'ant-design-vue/es/vc-upload/interface';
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
/** 已选图片:relation_id 用于提交,URL 用于预览 */
const imageId = ref('');
const imageUrl = ref('');

/** 上传图片:拿到 relation_id 与预览 URL(重复上传替换已有图片);参数对齐 a-upload customRequest 签名 */
const handleUpload = async (options: UploadRequestOption) => {
  uploading.value = true;
  try {
    const result = await uploadImage(options.file as File);
    imageId.value = result.relationId;
    imageUrl.value = result.url;
    message.success('图片上传成功');
  } catch {
    // 错误已由 uploadImage 提示
  } finally {
    uploading.value = false;
  }
};

/** 移除已选图片,清空 image_id 与预览 URL */
const removeImage = () => {
  imageId.value = '';
  imageUrl.value = '';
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

  loading.value = true;
  try {
    if (isEditMode.value && props.node) {
      // 编辑:description/image_id 始终传(空串表示清空)
      await processApi.updateNode({
        user_id: userId,
        node_id: props.node.node_id,
        node_name: form.value.node_name.trim(),
        description: form.value.description,
        image_id: imageId.value,
      });
      message.success('修改成功');
    } else {
      await processApi.createNode({
        user_id: userId,
        process_id: props.processId!,
        node_name: form.value.node_name.trim(),
        description: form.value.description || undefined,
        image_id: imageId.value || undefined,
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

// 每次打开时初始化:编辑回填(含已有图片),新增重置
watch(
  () => props.open,
  (val) => {
    if (val) {
      form.value = {
        node_name: props.node?.node_name || '',
        description: props.node?.description || '',
      };
      imageId.value = props.node?.image_id || '';
      imageUrl.value = props.node?.image_url || '';
      formRef.value?.clearValidate();
    }
  },
);
</script>

<style scoped lang="scss">
.image-area {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
}

.image-actions {
  margin-left: 8px;
}

.image-tip {
  margin-top: 8px;
  margin-bottom: 0;
  font-size: 12px;
  color: #999;
}
</style>
