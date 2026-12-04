<template>
  <!-- 入库记录编辑弹窗:仅可修改入库日期、照片、备注 -->
  <a-modal
    :open="visible"
    title="编辑入库记录"
    :confirm-loading="loading"
    :width="520"
    :mask-closable="false"
    @ok="handleSubmit"
    @cancel="handleCancel"
  >
    <a-form layout="horizontal" :label-col="{ span: 5 }" :wrapper-col="{ span: 17 }">
      <a-form-item label="入库单号">
        <span class="cell-code">{{ record?.record_no || '-' }}</span>
      </a-form-item>

      <a-form-item label="零件">
        <span>{{ record ? `${record.item_name || '-'} ${record.spec || ''}` : '-' }}</span>
      </a-form-item>

      <a-form-item label="数量">
        <span>{{ record ? `${record.quantity}${record.item_unit || ''}` : '-' }}</span>
      </a-form-item>

      <a-form-item label="入库日期" required>
        <a-date-picker
          :value="form.date ?? undefined"
          placeholder="请选择入库日期"
          style="width: 100%"
          :format="'YYYY-MM-DD'"
          @update:value="form.date = $event as Dayjs | null"
        />
      </a-form-item>

      <a-form-item label="入库照片">
        <a-upload
          :before-upload="beforeUpload"
          :custom-request="handleUpload"
          :max-count="1"
          list-type="picture-card"
          :disabled="uploading"
          :file-list="photoUrl ? ([{ url: photoUrl, uid: '1' }] as unknown as UploadFile[]) : []"
          @remove="handleRemovePhoto"
        >
          <div v-if="!photoUrl && !uploading">
            <plus-outlined />
            <div style="margin-top: 8px">上传照片</div>
          </div>
        </a-upload>
      </a-form-item>

      <a-form-item label="备注">
        <a-textarea
          v-model:value="form.remark"
          placeholder="请输入备注（可选）"
          :rows="3"
          :maxlength="500"
          show-count
        />
      </a-form-item>
    </a-form>
  </a-modal>
</template>

<script setup lang="ts">
/**
 * EditStockInModal — 入库记录编辑弹窗
 *
 * 仅允许修改入库日期、照片、备注;零件/规格/数量/仓库不可修改。
 * 传入 record 即为待编辑的入库记录。
 */
import { ref, reactive, watch } from 'vue';
import { message } from 'ant-design-vue';
import { PlusOutlined } from '@ant-design/icons-vue';
import type { UploadFile } from 'ant-design-vue/es/upload';
import type { UploadRequestOption } from 'ant-design-vue/es/vc-upload/interface';
import dayjs, { type Dayjs } from 'dayjs';
import { inventoryApi, fileApi } from '@/api/inventory';
import type { StockInRecord } from '@/types/inventory';

interface Props {
  /** 弹窗显隐,由父组件 v-model:visible 控制 */
  visible: boolean;
  /** 待编辑的入库记录 */
  record: StockInRecord | null;
}

const props = defineProps<Props>();

interface Emits {
  (e: 'update:visible', value: boolean): void;
  /** 编辑成功后通知父组件刷新列表 */
  (e: 'success'): void;
}

const emit = defineEmits<Emits>();

/** 提交时的 loading,会禁用弹窗确认按钮 */
const loading = ref(false);
/** 照片上传中 */
const uploading = ref(false);
/** 当前已上传照片的展示地址;为空表示未上传(受控 file-list 依据它展示缩略图) */
const photoUrl = ref<string>('');

/** 表单数据模型 */
const form = reactive({
  date: null as Dayjs | null,
  /** 当前生效的照片ID;移除照片后为空字符串,提交时表示清空照片 */
  photo_id: '',
  remark: '',
});

/**
 * 监听弹窗显隐,打开时用 props.record 回填表单(含已有照片),关闭时重置
 */
watch(
  () => props.visible,
  (visible) => {
    if (visible && props.record) {
      form.date = props.record.date ? dayjs(props.record.date) : null;
      form.photo_id = props.record.photo_id || '';
      form.remark = props.record.remark || '';
      // 已有照片直接回显
      photoUrl.value = props.record.photo_url || '';
    } else if (!visible) {
      form.date = null;
      form.photo_id = '';
      form.remark = '';
      photoUrl.value = '';
    }
  },
);

/** 上传前校验:仅图片且不超过 5MB */
const beforeUpload = (file: File) => {
  if (!file.type.startsWith('image/')) {
    message.error('只能上传图片文件');
    return false;
  }
  if (file.size / 1024 / 1024 >= 5) {
    message.error('图片大小不能超过5MB');
    return false;
  }
  return true;
};

/**
 * 自定义上传:调用文件上传接口,成功后记录 relation_id
 * 受控方式:设置 photoUrl 后 file-list 立即展示缩略图
 */
const handleUpload = async (options: UploadRequestOption) => {
  const { file } = options as unknown as { file: File };
  uploading.value = true;
  try {
    const data = await fileApi.uploadFile(file);
    form.photo_id = data.relation_id;
    photoUrl.value = data.url;
    message.success('照片上传成功');
  } catch {
    message.error('照片上传失败');
    photoUrl.value = '';
  } finally {
    uploading.value = false;
  }
};

// 移除已上传照片(提交时传空 photo_id,后端清空照片)
const handleRemovePhoto = () => {
  form.photo_id = '';
  photoUrl.value = '';
};

/**
 * 提交编辑
 * 照片被移除时传空字符串,后端将清空 photo_id
 */
async function handleSubmit() {
  if (!props.record) return;
  if (!form.date) {
    message.error('请选择入库日期');
    return;
  }

  loading.value = true;
  try {
    await inventoryApi.updateStockIn({
      record_id: props.record.record_id,
      date: form.date.format('YYYY-MM-DD'),
      // 未换照片时传原 photo_id(保持不变);移除照片时传空字符串(清空)
      photo_id: form.photo_id || '',
      remark: form.remark,
    });
    message.success('修改成功');
    emit('success');
    emit('update:visible', false);
  } catch {
    // 业务错误由 request 拦截器统一弹窗
  } finally {
    loading.value = false;
  }
}

/** 取消编辑,关闭弹窗(不保存) */
function handleCancel() {
  emit('update:visible', false);
}
</script>

<style scoped>
.cell-code {
  font-family: 'Courier New', Consolas, monospace;
  font-size: 14px;
  color: #52525b;
  background: #f4f4f5;
  padding: 2px 8px;
  border-radius: 4px;
}
</style>
