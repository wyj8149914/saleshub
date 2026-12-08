<template>
  <a-modal
    :open="open"
    title="销售订单发货"
    :confirm-loading="loading"
    :mask-closable="false"
    width="560px"
    ok-text="确认发货"
    cancel-text="取消"
    @ok="handleSubmit"
    @cancel="emit('update:open', false)"
  >
    <a-alert
      v-if="order"
      :message="`订单 ${order.order_no} · ${order.order_title}`"
      description="发货前校验:该订单关联的全部生产订单须已完成包装(待发货);发货后订单状态变为已交货"
      type="info"
      show-icon
      class="ship-alert"
    />
    <a-form layout="vertical">
      <a-form-item label="发货单号" required>
        <a-input v-model:value="shipmentNo" placeholder="填写快递/物流单号" :maxlength="50" />
      </a-form-item>
      <a-form-item label="发货图片(1~9张)" required>
        <div class="image-list">
          <div v-for="(img, idx) in images" :key="img.relationId" class="image-item">
            <img :src="img.url" class="image-thumb" />
            <a-button
              type="link"
              danger
              size="small"
              class="image-del"
              @click="removeImage(idx)"
            >
              移除
            </a-button>
          </div>
          <a-upload
            :show-upload-list="false"
            :before-upload="handleUpload"
            accept="image/*"
            :disabled="images.length >= 9 || uploading"
          >
            <a-button :loading="uploading" :disabled="images.length >= 9">
              <template #icon><UploadOutlined /></template>
              上传图片
            </a-button>
          </a-upload>
        </div>
      </a-form-item>
    </a-form>
  </a-modal>
</template>

<script setup lang="ts">
/**
 * 销售订单发货弹窗
 * 填写发货单号+上传发货图片(复用 MinIO 上传通道),提交 /production/ship:
 * 后端校验关联生产订单全部待发货后,回写订单已交货并将生产订单置已发货
 */
import { ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import { UploadOutlined } from '@ant-design/icons-vue';
import { productionApi } from '@/api/production';
import type { SalesOrder } from '@/types/salesOrder';
import { uploadImage } from '@/utils/upload';
import { useAuthStore } from '@/stores/auth';

interface ImageItem {
  /** minio_file.relation_id */
  relationId: string;
  /** 预览地址 */
  url: string;
}

interface Props {
  /** 弹窗可见性(v-model:open) */
  open: boolean;
  /** 目标销售订单 */
  order: SalesOrder | null;
}

const props = defineProps<Props>();

interface Emits {
  (e: 'update:open', value: boolean): void;
  (e: 'success'): void;
}

const emit = defineEmits<Emits>();
const authStore = useAuthStore();

const loading = ref(false);
const uploading = ref(false);
const shipmentNo = ref('');
const images = ref<ImageItem[]>([]);

/** 打开时重置 */
watch(
  () => props.open,
  (open) => {
    if (open) {
      shipmentNo.value = '';
      images.value = [];
    }
  }
);

/** 上传单张图片(类型/大小校验在 uploadImage 内) */
const handleUpload = async (file: File) => {
  if (images.value.length >= 9) {
    message.warning('发货图片最多9张');
    return false;
  }
  uploading.value = true;
  try {
    const result = await uploadImage(file);
    images.value.push({ relationId: result.relationId, url: result.url });
  } catch {
    // 错误已在 uploadImage 内提示
  } finally {
    uploading.value = false;
  }
  return false; // 阻止 a-upload 默认上传行为
};

const removeImage = (idx: number) => {
  images.value.splice(idx, 1);
};

/** 提交发货 */
const handleSubmit = async () => {
  if (!authStore.user || !props.order) return;
  if (!shipmentNo.value.trim()) {
    message.warning('请填写发货单号');
    return;
  }
  if (images.value.length === 0) {
    message.warning('请至少上传一张发货图片');
    return;
  }
  loading.value = true;
  try {
    const res = await productionApi.ship({
      user_id: authStore.user.user_id,
      order_id: props.order.order_id,
      shipment_no: shipmentNo.value.trim(),
      shipment_images: images.value.map((img) => img.relationId),
    });
    if (res.result === 0) {
      message.success('发货成功');
      emit('update:open', false);
      emit('success');
    } else {
      message.error(res.msg || '发货失败');
    }
  } catch {
    // 错误已由全局拦截器提示
  } finally {
    loading.value = false;
  }
};
</script>

<style scoped>
.ship-alert {
  margin-bottom: 16px;
}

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
  gap: 2px;
}

.image-thumb {
  width: 80px;
  height: 80px;
  object-fit: cover;
  border-radius: 6px;
  border: 1px solid #e5e7eb;
}
</style>
