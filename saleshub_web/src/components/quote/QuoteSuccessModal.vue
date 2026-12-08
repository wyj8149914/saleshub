<template>
  <a-modal
    :open="open"
    title="标记成交"
    :confirm-loading="loading"
    :mask-closable="false"
    width="560px"
    ok-text="确认成交"
    cancel-text="取消"
    @ok="handleSubmit"
    @cancel="handleCancel"
  >
    <a-spin :spinning="detailLoading">
      <!-- 生成订单摘要:客户/金额/明细行数来自报价单数据 -->
      <a-descriptions :column="2" bordered size="small" class="summary">
        <a-descriptions-item label="报价单编号">{{ quote?.quote_no }}</a-descriptions-item>
        <a-descriptions-item label="报价日期">{{ quote?.quote_date }}</a-descriptions-item>
        <a-descriptions-item label="客户名称" :span="2">{{ quote?.customer_name }}</a-descriptions-item>
        <a-descriptions-item label="报价总金额">
          <span class="amount-text">¥{{ formatAmount(quote?.total_amount ?? '0') }}</span>
        </a-descriptions-item>
        <a-descriptions-item label="明细行数">{{ detail?.items.length ?? '-' }}</a-descriptions-item>
      </a-descriptions>

      <a-form layout="vertical" class="order-title-form">
        <a-form-item
          label="订单名称"
          name="order_title"
          :rules="[
            { required: true, message: '请输入订单名称' },
            { max: 100, message: '订单名称最长100字符' },
          ]"
          extra="确认成交后将按此名称自动生成销售订单(客户与金额自动带入)"
        >
          <a-input v-model:value="orderTitle" placeholder="请输入订单名称" />
        </a-form-item>
      </a-form>
    </a-spin>
  </a-modal>
</template>

<script setup lang="ts">
/**
 * 报价单成交确认弹窗
 * 展示生成订单的摘要(客户/金额/明细行数),订单名称可修改(默认 客户名称-首个产品名称);
 * 确认后调 updateStatus(biz_status=2),服务端同一事务内生成销售订单:
 * 一张报价单只生成一张订单,重复成交由服务端关联既有订单并提示
 */
import { ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import { quoteApi } from '@/api/quote';
import { useAuthStore } from '@/stores/auth';
import { defaultOrderTitle, formatAmount } from '@/utils/quote';
import type { QuoteDetail, QuoteListItem } from '@/types/quotation';

interface Props {
  /** 弹窗可见性(v-model:open) */
  open: boolean;
  /** 目标报价单(列表项) */
  quote: QuoteListItem | null;
}

interface Emits {
  (e: 'update:open', value: boolean): void;
  (e: 'success'): void;
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const authStore = useAuthStore();
const loading = ref(false);
const detailLoading = ref(false);

/** 报价单详情(打开时拉取,取首个产品名称生成默认订单名称) */
const detail = ref<QuoteDetail | null>(null);

/** 生成订单的订单名称(默认值见 defaultOrderTitle) */
const orderTitle = ref('');

/** 打开时拉取详情并预填默认订单名称 */
const prepare = async () => {
  if (!props.quote) return;
  detail.value = null;
  orderTitle.value = defaultOrderTitle(props.quote.customer_name);
  detailLoading.value = true;
  try {
    const res = await quoteApi.detail(props.quote.quote_id);
    detail.value = res.datas;
    orderTitle.value = defaultOrderTitle(props.quote.customer_name, res.datas?.items[0]?.product_name);
  } catch {
    // 详情拉取失败仍允许提交,错误已由全局拦截器提示
  } finally {
    detailLoading.value = false;
  }
};

/** 确认成交:调 updateStatus 并按返回提示新建/关联订单 */
const handleSubmit = async () => {
  const userId = authStore.user?.user_id;
  if (!userId) {
    message.error('用户信息缺失,请重新登录后再试');
    return;
  }
  if (!orderTitle.value.trim()) {
    message.error('请输入订单名称');
    return;
  }
  if (!props.quote) return;
  loading.value = true;
  try {
    const res = await quoteApi.updateStatus({
      user_id: userId,
      quote_id: props.quote.quote_id,
      biz_status: 2,
      order_title: orderTitle.value.trim(),
    });
    const datas = res.datas;
    if (datas?.order_created === false && datas.order_no) {
      message.success(`该报价单已生成过销售订单「${datas.order_no}」,已直接关联`);
    } else {
      message.success(`成交成功,已自动生成销售订单「${datas?.order_no ?? ''}」`);
    }
    emit('update:open', false);
    emit('success');
  } catch {
    // 失败已由全局拦截器提示
  } finally {
    loading.value = false;
  }
};

const handleCancel = () => {
  emit('update:open', false);
};

watch(
  () => props.open,
  (val) => {
    if (val) {
      prepare();
    }
  },
);
</script>

<style scoped lang="scss">
.summary {
  margin-bottom: 16px;
}

.order-title-form {
  margin-top: 4px;
}

.amount-text {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
</style>
