<template>
  <a-modal
    :open="open"
    :title="isEdit ? '修改报价单' : '新建报价单'"
    :confirm-loading="loading"
    :mask-closable="false"
    width="1080px"
    ok-text="提交"
    cancel-text="取消"
    @ok="handleSubmit"
    @cancel="handleCancel"
  >
    <a-spin :spinning="detailLoading">
      <a-form ref="formRef" :model="form" layout="vertical">
        <a-row :gutter="16">
          <a-col :span="10">
            <!-- 客户下拉:从客户档案选择,带出联系人/电话/地址快照;成交后锁定 -->
            <a-form-item label="客户" name="customer_id" :rules="[{ required: true, message: '请选择客户' }]">
              <a-select
                v-model:value="form.customer_id"
                placeholder="请选择客户"
                show-search
                option-filter-prop="label"
                :options="customerOptions"
                :disabled="locked"
                :loading="customerLoading"
              />
            </a-form-item>
          </a-col>
          <a-col :span="7">
            <!-- 报价日期:新建默认当天,允许补录历史;成交后锁定 -->
            <a-form-item label="报价日期" name="quote_date" :rules="[{ required: true, message: '请选择报价日期' }]">
              <a-date-picker
                v-model:value="form.quote_date"
                value-format="YYYY-MM-DD"
                placeholder="请选择报价日期"
                style="width: 100%"
                :disabled="locked"
              />
            </a-form-item>
          </a-col>
          <a-col :span="7">
            <a-form-item
              label="报价有效期(天)"
              name="valid_days"
              :rules="[{ required: true, message: '请输入报价有效期' }]"
            >
              <a-input-number v-model:value="form.valid_days" :min="1" :precision="0" style="width: 100%" />
            </a-form-item>
          </a-col>
        </a-row>

        <!-- 客户快照信息:新建时展示所选档案信息,编辑时展示单据快照 -->
        <div class="customer-snapshot">
          <span>联系人：{{ snapshot.contact_name || '-' }}</span>
          <span>联系方式：{{ snapshot.contact_phone || '-' }}</span>
          <span>客户地址：{{ snapshot.customer_address || '-' }}</span>
        </div>

        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item
              label="相关说明(货期)"
              name="delivery_note"
              :rules="[{ max: 500, message: '相关说明最长500字符' }]"
            >
              <a-textarea v-model:value="form.delivery_note" placeholder="如：货期7天内(可选)" :rows="2" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item
              label="相关开票说明"
              name="invoice_note"
              :rules="[{ max: 500, message: '开票说明最长500字符' }]"
            >
              <a-textarea
                v-model:value="form.invoice_note"
                placeholder="如：以上报价为含1%普/专票，含运费(可选)"
                :rows="5"
              />
            </a-form-item>
          </a-col>
        </a-row>

        <!-- 报价明细:产品/规格自由填写,行金额与合计自动计算;成交后锁定 -->
        <a-form-item label="报价明细" :help="itemError || undefined" :validate-status="itemError ? 'error' : ''">
          <a-table
            :columns="itemColumns"
            :data-source="rows"
            :pagination="false"
            bordered
            size="small"
            :row-key="(record: QuoteRow) => record.key"
            :scroll="{ x: 'max-content' }"
          >
            <template #bodyCell="{ column, record, index }">
              <template v-if="column.key === 'index'">{{ index + 1 }}</template>

              <template v-else-if="column.key === 'product_name'">
                <a-input
                  v-model:value="record.product_name"
                  placeholder="产品名称"
                  :maxlength="100"
                  :disabled="locked"
                />
              </template>

              <template v-else-if="column.key === 'spec1'">
                <a-input v-model:value="record.spec1" placeholder="规格1(可选)" :maxlength="200" :disabled="locked" />
              </template>

              <template v-else-if="column.key === 'spec2'">
                <a-input v-model:value="record.spec2" placeholder="规格2(可选)" :maxlength="200" :disabled="locked" />
              </template>

              <template v-else-if="column.key === 'unit'">
                <a-input v-model:value="record.unit" placeholder="如:片" :maxlength="20" :disabled="locked" />
              </template>

              <template v-else-if="column.key === 'quantity'">
                <a-input-number
                  v-model:value="record.quantity"
                  :min="1"
                  :precision="0"
                  style="width: 100%"
                  :disabled="locked"
                />
              </template>

              <template v-else-if="column.key === 'price'">
                <a-input-number
                  v-model:value="record.price"
                  :min="0"
                  :precision="2"
                  style="width: 100%"
                  :disabled="locked"
                />
              </template>

              <template v-else-if="column.key === 'amount'">
                <span class="amount-text">¥{{ formatAmount(calcItemAmount(record.quantity, record.price)) }}</span>
              </template>

              <template v-else-if="column.key === 'remark'">
                <a-input v-model:value="record.remark" placeholder="备注(可选)" :maxlength="500" :disabled="locked" />
              </template>

              <template v-else-if="column.key === 'action'">
                <a-button
                  v-if="rows.length > 1"
                  type="link"
                  size="small"
                  danger
                  :disabled="locked"
                  @click="removeRow(record.key)"
                >
                  删除
                </a-button>
              </template>
            </template>
            <template #summary>
              <a-table-summary-row>
                <a-table-summary-cell :index="0" :col-span="7" align="right">
                  <span class="total-label">合计：</span>
                </a-table-summary-cell>
                <a-table-summary-cell :index="1">
                  <span class="amount-text">¥{{ formatAmount(totalAmount) }}</span>
                </a-table-summary-cell>
                <a-table-summary-cell :index="2" />
              </a-table-summary-row>
            </template>
          </a-table>
          <a-button v-if="!locked" type="dashed" block class="add-row-btn" @click="addRow">
            <template #icon><PlusOutlined /></template>
            添加明细行
          </a-button>
        </a-form-item>
      </a-form>
    </a-spin>
  </a-modal>
</template>

<script setup lang="ts">
/**
 * 新建/修改报价单弹窗(props.quote 为 null 表示新建)
 * - 客户从客户档案下拉选择,自动带出联系人/电话/地址快照
 * - 报价日期默认当天;明细行产品/规格自由填写,行金额与合计自动计算
 * - 已成交报价单(biz_status=2)锁定客户/日期/明细,仅允许修改说明类字段
 * - 提交前用 validateQuoteItems 做明细校验;行金额由服务端二次计算落库
 */
import { computed, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import { PlusOutlined } from '@ant-design/icons-vue';
import dayjs from 'dayjs';
import { customerApi } from '@/api/customer';
import { quoteApi } from '@/api/quote';
import { useAuthStore } from '@/stores/auth';
import { calcItemAmount, calcTotalAmount, formatAmount, validateQuoteItems } from '@/utils/quote';
import type { QuoteFormItemRow } from '@/utils/quote';
import type { Customer, QuoteDetail, QuoteListItem } from '@/types/quotation';

/** 编辑态明细行(本地编辑结构,key 仅用于行 diff) */
interface QuoteRow extends QuoteFormItemRow {
  key: number;
  spec1: string;
  spec2: string;
  unit: string;
  remark: string;
}

/** 明细表列定义 */
const itemColumns = [
  { title: '序号', key: 'index', width: 50 },
  { title: '产品名称', key: 'product_name', width: 170 },
  { title: '详情规格1', key: 'spec1', width: 130 },
  { title: '详情规格2', key: 'spec2', width: 130 },
  { title: '单位', key: 'unit', width: 70 },
  { title: '数量', key: 'quantity', width: 90 },
  { title: '单价', key: 'price', width: 100 },
  { title: '金额', key: 'amount', width: 100 },
  { title: '备注', key: 'remark', width: 120 },
  { title: '操作', key: 'action', width: 60 },
];

interface Props {
  /** 弹窗可见性(v-model:open) */
  open: boolean;
  /** 编辑目标报价单,null 表示新建 */
  quote: QuoteListItem | null;
}

interface Emits {
  (e: 'update:open', value: boolean): void;
  (e: 'success'): void;
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const authStore = useAuthStore();
const formRef = ref();
const loading = ref(false);
const detailLoading = ref(false);

/** 是否编辑模式;已成交报价单锁定明细相关字段 */
const isEdit = computed(() => !!props.quote);
const locked = computed(() => !!props.quote && props.quote.biz_status === 2);

/** 表单数据 */
const form = ref({
  customer_id: undefined as string | undefined,
  quote_date: '',
  delivery_note: '货期7天内',
  invoice_note: `1、以上报价为含1%普/专票，含运费；
  2、报价单有效期为15天，逾期请及时与我司联系；
  3、未尽事宜请联系我司增加或修改。`,
  valid_days: 15 as number | undefined,
});

/** 明细行 */
const rows = ref<QuoteRow[]>([]);
let rowKeySeed = 0;

/** 明细校验错误消息(随输入即时更新) */
const itemError = computed(() => validateQuoteItems(rows.value));

/** 总金额(两位小数字符串) */
const totalAmount = computed(() => calcTotalAmount(rows.value));

/** 客户档案选项与原始数据(打开时拉取一次) */
const customers = ref<Customer[]>([]);
const customerLoading = ref(false);
const customerOptions = computed(() => customers.value.map((c) => ({ label: c.customer_name, value: c.customer_id })));

/** 编辑时已加载的报价单详情(用于展示快照客户信息) */
const editDetail = ref<QuoteDetail | null>(null);

/** 客户快照展示:编辑时展示单据快照,新建时展示所选客户档案信息 */
const snapshot = computed(() => {
  if (isEdit.value && editDetail.value) {
    return {
      contact_name: editDetail.value.contact_name,
      contact_phone: editDetail.value.contact_phone,
      customer_address: editDetail.value.customer_address ?? '',
    };
  }
  const selected = customers.value.find((c) => c.customer_id === form.value.customer_id);
  return {
    contact_name: selected?.contact_name ?? '',
    contact_phone: selected?.contact_phone ?? '',
    customer_address: selected?.address ?? '',
  };
});

/** 新增一行明细 */
const addRow = () => {
  rowKeySeed += 1;
  rows.value.push({
    key: rowKeySeed,
    product_name: '',
    spec1: '',
    spec2: '',
    unit: '',
    quantity: undefined,
    price: undefined,
    remark: '',
  });
};

/** 删除一行明细 */
const removeRow = (key: number) => {
  rows.value = rows.value.filter((row) => row.key !== key);
};

/** 拉取客户档案选项(只取正常状态客户) */
const loadCustomers = async () => {
  customerLoading.value = true;
  try {
    const res = await customerApi.list({ pageIndex: 1, pageSize: 200, status: 1 });
    customers.value = res.datas.items || [];
  } catch {
    // 错误已由全局拦截器提示
  } finally {
    customerLoading.value = false;
  }
};

/** 编辑时拉取报价单详情回填 */
const loadDetail = async () => {
  if (!props.quote) return;
  detailLoading.value = true;
  try {
    const res = await quoteApi.detail(props.quote.quote_id);
    const data = res.datas;
    if (!data) return;
    editDetail.value = data;
    form.value.customer_id = data.customer_id;
    form.value.quote_date = data.quote_date;
    form.value.delivery_note = data.delivery_note ?? '';
    form.value.invoice_note = data.invoice_note ?? '';
    form.value.valid_days = data.valid_days;
    rows.value = data.items.map((item) => {
      rowKeySeed += 1;
      return {
        key: rowKeySeed,
        product_name: item.product_name,
        spec1: item.spec1 ?? '',
        spec2: item.spec2 ?? '',
        unit: item.unit ?? '',
        quantity: item.quantity,
        price: Number(item.price),
        remark: item.remark ?? '',
      };
    });
  } catch {
    // 错误已由全局拦截器提示
  } finally {
    detailLoading.value = false;
  }
};

/** 重置表单:新建默认当天+15天有效期+一行空明细;编辑时拉取详情回填 */
const resetForm = () => {
  form.value = {
    customer_id: undefined,
    quote_date: dayjs().format('YYYY-MM-DD'),
    delivery_note: '',
    invoice_note: '',
    valid_days: 15,
  };
  rows.value = [];
  editDetail.value = null;
  if (props.quote) {
    loadDetail();
  } else {
    addRow();
  }
};

/** 提交:校验客户/日期/明细后按模式调用 create/update */
const handleSubmit = async () => {
  try {
    await formRef.value?.validate();
  } catch {
    return;
  }
  const itemErr = validateQuoteItems(rows.value);
  if (itemErr) {
    message.error(itemErr);
    return;
  }
  const userId = authStore.user?.user_id;
  if (!userId) {
    message.error('用户信息缺失,请重新登录后再试');
    return;
  }
  loading.value = true;
  try {
    const items = rows.value.map((row) => ({
      product_name: row.product_name.trim(),
      spec1: row.spec1.trim() || undefined,
      spec2: row.spec2.trim() || undefined,
      unit: row.unit.trim() || undefined,
      quantity: row.quantity!,
      price: row.price!,
      remark: row.remark.trim() || undefined,
    }));

    if (isEdit.value && props.quote) {
      await quoteApi.update({
        user_id: userId,
        quote_id: props.quote.quote_id,
        // 成交锁定:明细相关字段不传,仅更新说明类字段
        ...(locked.value
          ? {}
          : {
              customer_id: form.value.customer_id!,
              quote_date: form.value.quote_date,
              items,
            }),
        delivery_note: form.value.delivery_note || undefined,
        invoice_note: form.value.invoice_note || undefined,
        valid_days: form.value.valid_days,
      });
      message.success('报价单修改成功');
    } else {
      await quoteApi.create({
        user_id: userId,
        customer_id: form.value.customer_id!,
        quote_date: form.value.quote_date,
        delivery_note: form.value.delivery_note || undefined,
        invoice_note: form.value.invoice_note || undefined,
        valid_days: form.value.valid_days,
        items,
      });
      message.success('报价单创建成功');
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

// 打开弹窗时拉取客户选项并重置表单;关闭时清除校验状态
watch(
  () => props.open,
  (val) => {
    if (!val) {
      formRef.value?.clearValidate();
      return;
    }
    loadCustomers();
    resetForm();
  },
);
</script>

<style scoped lang="scss">
/* 客户快照信息行 */
.customer-snapshot {
  display: flex;
  gap: 24px;
  margin-bottom: 12px;
  padding: 8px 12px;
  background: #f5f7fa;
  border-radius: 6px;
  color: #52525b;
  font-size: 13px;
}

.add-row-btn {
  margin-top: 8px;
}

.amount-text {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.total-label {
  font-weight: 600;
}
</style>
