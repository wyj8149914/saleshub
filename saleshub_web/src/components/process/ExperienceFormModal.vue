<template>
  <a-modal
    :open="open"
    :title="isEditMode ? '编辑经验记录' : '新增经验记录'"
    :confirm-loading="loading"
    :mask-closable="false"
    width="560px"
    ok-text="提交"
    cancel-text="取消"
    @ok="handleSubmit"
    @cancel="emit('update:open', false)"
  >
    <a-form ref="formRef" :model="form" layout="vertical">
      <a-form-item label="经验分类" name="category_id" :rules="[{ required: true, message: '请选择经验分类' }]">
        <a-select
          v-model:value="form.category_id"
          placeholder="请选择经验分类"
          :options="categoryOptions"
          show-search
          option-filter-prop="label"
        />
      </a-form-item>
      <a-form-item label="描述信息" name="description" :rules="[{ required: true, message: '请输入描述信息' }]">
        <a-textarea
          v-model:value="form.description"
          placeholder="记录经验内容、注意事项等"
          :maxlength="1000"
          :rows="4"
          show-count
        />
      </a-form-item>
      <a-form-item label="图片">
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
        <p class="image-tip">仅支持一张现场图片,重复上传将替换已有图片</p>
      </a-form-item>
    </a-form>
  </a-modal>
</template>

<script setup lang="ts">
/**
 * 新增/编辑经验记录弹窗
 * 分类必填(经验分类)、描述必填,现场图片(单张)选填;
 * 记录人取当前登录用户、记录时间取创建时间,均由后端自动记录;
 * 图片先上传文件接口拿 relation_id 再随表单提交,预览用返回的 URL
 */
import { computed, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import { PlusOutlined } from '@ant-design/icons-vue';
import type { UploadRequestOption } from 'ant-design-vue/es/vc-upload/interface';
import { experienceApi } from '@/api/experience';
import { uploadImage } from '@/utils/upload';
import { useAuthStore } from '@/stores/auth';
import type { ExperienceRecordItem } from '@/types/experience';
import type { ProcessCategory } from '@/types/process';

interface Props {
  /** 弹窗可见性(v-model:open) */
  open: boolean;
  /** 编辑目标记录,不传为新增 */
  record?: ExperienceRecordItem | null;
  /** 经验分类下拉选项(仅正常状态经验分类) */
  categories: ProcessCategory[];
}

interface Emits {
  (e: 'update:open', value: boolean): void;
  (e: 'success'): void;
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const authStore = useAuthStore();

const isEditMode = computed(() => !!props.record);

/** 分类下拉选项(正常状态) */
const categoryOptions = computed(() =>
  props.categories.map((category) => ({ label: category.category_name, value: category.category_id })),
);

const formRef = ref();
const loading = ref(false);
const uploading = ref(false);
const form = ref({
  category_id: '' as string,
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
    if (isEditMode.value && props.record) {
      // 编辑:description/image_id 始终传(image_id 空串表示清空)
      await experienceApi.update({
        user_id: userId,
        experience_id: props.record.experience_id,
        category_id: form.value.category_id,
        description: form.value.description,
        image_id: imageId.value,
      });
      message.success('修改成功');
    } else {
      await experienceApi.create({
        user_id: userId,
        category_id: form.value.category_id,
        description: form.value.description,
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
        category_id: props.record?.category_id || '',
        description: props.record?.description || '',
      };
      imageId.value = props.record?.image_id || '';
      imageUrl.value = props.record?.image_url || '';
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
