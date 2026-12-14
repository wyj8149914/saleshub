<template>
  <a-modal
    :open="open"
    :title="modalTitle"
    :confirm-loading="loading"
    :mask-closable="false"
    width="900px"
    ok-text="提交"
    cancel-text="取消"
    @ok="handleSubmit"
    @cancel="handleCancel"
  >
    <a-form ref="formRef" :model="form" layout="vertical">
      <!-- 编号(编辑时只读展示,服务端生成不可改) -->
      <a-alert v-if="isEdit" type="info" show-icon class="no-alert">
        <template #message>合同编号:{{ contract?.contract_no }}(系统生成,不可修改)</template>
      </a-alert>

      <!-- 基本信息 -->
      <a-row :gutter="12">
        <a-col :span="8">
          <a-form-item label="子类型" name="sub_type">
            <a-select
              v-model:value="form.sub_type"
              placeholder="请选择子类型(可选)"
              allow-clear
              :options="subTypeOptions"
            />
          </a-form-item>
        </a-col>
        <a-col :span="8">
          <a-form-item label="签订日期" name="sign_date" :rules="[{ required: true, message: '请选择签订日期' }]">
            <a-date-picker
              :value="form.sign_date ?? undefined"
              placeholder="请选择日期"
              style="width: 100%"
              format="YYYY-MM-DD"
              :allow-clear="false"
              @change="(v: string | Dayjs) => (form.sign_date = v as Dayjs)"
            />
          </a-form-item>
        </a-col>
        <a-col :span="8" v-if="isBiz">
          <a-form-item label="对方单位" name="counterparty" :rules="[{ required: true, message: '请输入对方单位' }]">
            <a-input v-model:value="form.counterparty" placeholder="请输入对方单位" :maxlength="100" />
          </a-form-item>
        </a-col>
        <a-col :span="8" v-else>
          <span></span>
        </a-col>
      </a-row>

      <a-form-item label="描述" name="description" :rules="[{ required: true, message: '请输入描述' }]">
        <a-textarea
          v-model:value="form.description"
          placeholder="合同名称/摘要"
          :rows="2"
          :maxlength="200"
          show-count
        />
      </a-form-item>

      <!-- 收入/支出共有字段 -->
      <template v-if="isBiz">
        <a-row :gutter="12">
          <a-col :span="8">
            <a-form-item label="联系人" name="contact_name">
              <a-input v-model:value="form.contact_name" placeholder="请输入联系人(可选)" :maxlength="50" />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="联系方式" name="contact_phone">
              <a-input v-model:value="form.contact_phone" placeholder="请输入联系方式(可选)" :maxlength="20" />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="合同总额(含税)" name="total_amount">
              <a-input-number
                :value="form.total_amount ?? undefined"
                placeholder="合同总额(可选)"
                :min="0"
                :precision="2"
                style="width: 100%"
                @change="(v: string | number) => (form.total_amount = (v as number) ?? null)"
              />
            </a-form-item>
          </a-col>
        </a-row>
        <a-row :gutter="12">
          <a-col :span="8">
            <a-form-item label="预付金额" name="prepay_amount">
              <a-input-number
                :value="form.prepay_amount ?? undefined"
                placeholder="预付金额(可选)"
                :min="0"
                :precision="2"
                style="width: 100%"
                @change="(v: string | number) => (form.prepay_amount = (v as number) ?? null)"
              />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="终付金额" name="final_amount">
              <a-input-number
                :value="form.final_amount ?? undefined"
                placeholder="终付金额(可选)"
                :min="0"
                :precision="2"
                style="width: 100%"
                @change="(v: string | number) => (form.final_amount = (v as number) ?? null)"
              />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="终止日期" name="end_date">
              <a-date-picker
                :value="form.end_date ?? undefined"
                placeholder="实际终止日(可选)"
                style="width: 100%"
                format="YYYY-MM-DD"
                @change="(v: string | Dayjs) => (form.end_date = (v as Dayjs) ?? null)"
              />
            </a-form-item>
          </a-col>
        </a-row>
      </template>

      <!-- 收入专属字段 -->
      <template v-if="isIncome">
        <a-row :gutter="12">
          <a-col :span="8">
            <a-form-item label="发票要求" name="invoice_requirement">
              <a-input v-model:value="form.invoice_requirement" placeholder="如:1%专票(可选)" :maxlength="200" />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="预结束日" name="planned_end_date">
              <a-date-picker
                :value="form.planned_end_date ?? undefined"
                placeholder="预计履行结束日(可选)"
                style="width: 100%"
                format="YYYY-MM-DD"
                @change="(v: string | Dayjs) => (form.planned_end_date = (v as Dayjs) ?? null)"
              />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="预催款日期" name="remind_date">
              <a-date-picker
                :value="form.remind_date ?? undefined"
                placeholder="提前15天提醒(可选)"
                style="width: 100%"
                format="YYYY-MM-DD"
                @change="(v: string | Dayjs) => (form.remind_date = (v as Dayjs) ?? null)"
              />
            </a-form-item>
          </a-col>
        </a-row>
      </template>

      <!-- 支出专属字段 -->
      <a-row v-if="isExpense" :gutter="12">
        <a-col :span="8">
          <a-form-item label="汇款方式" name="remit_type">
            <a-select
              v-model:value="form.remit_type"
              placeholder="请选择汇款方式(可选)"
              allow-clear
              :options="remitTypeOptions"
            />
          </a-form-item>
        </a-col>
      </a-row>

      <!-- 单据形态与收入开票标记 -->
      <a-row :gutter="12">
        <a-col :span="8">
          <a-form-item label="是否开票" name="is_invoiced" v-if="isIncome">
            <a-checkbox
              :checked="form.is_invoiced === YesNo.YES"
              @change="(e: CheckboxChangeEvent) => (form.is_invoiced = e.target.checked ? YesNo.YES : YesNo.NO)"
            >
              已开票
            </a-checkbox>
          </a-form-item>
        </a-col>
        <a-col :span="8">
          <a-form-item label="是否收票" name="is_invoice_received" v-if="isExpense">
            <a-checkbox
              :checked="form.is_invoice_received === YesNo.YES"
              @change="(e: CheckboxChangeEvent) => (form.is_invoice_received = e.target.checked ? YesNo.YES : YesNo.NO)"
            >
              已收票
            </a-checkbox>
          </a-form-item>
        </a-col>
        <a-col :span="16">
          <a-form-item label="合同形态">
            <a-checkbox
              :checked="form.is_electronic === YesNo.YES"
              @change="(e: CheckboxChangeEvent) => (form.is_electronic = e.target.checked ? YesNo.YES : YesNo.NO)"
            >
              电子合同
            </a-checkbox>
            <a-checkbox
              :checked="form.is_paper === YesNo.YES"
              @change="(e: CheckboxChangeEvent) => (form.is_paper = e.target.checked ? YesNo.YES : YesNo.NO)"
            >
              纸质合同
            </a-checkbox>
          </a-form-item>
        </a-col>
      </a-row>

      <!-- 附件上传(不设张数上限,单文件10MB) -->
      <a-form-item label="上传文件">
        <a-upload :show-upload-list="false" :before-upload="handleUploadFile" :disabled="uploading">
          <a-button :loading="uploading">
            <UploadOutlined />
            选择文件
          </a-button>
        </a-upload>
        <div v-if="uploadedFiles.length" class="attachment-list">
          <div v-for="(file, idx) in uploadedFiles" :key="file.relationId" class="attachment-item">
            <FileOutlined />
            <a :href="file.url" target="_blank" class="attachment-name">{{ file.name }}</a>
            <a-button type="link" size="small" danger @click="removeAttachment(idx)">移除</a-button>
          </div>
        </div>
      </a-form-item>

      <!-- 合同明细(仅收入类) -->
      <template v-if="isIncome">
        <div class="batch-header">
          <span class="batch-label">合同明细(产品名称必填,产品编码/SN码选填)</span>
          <a-button type="link" size="small" @click="addItemRow">
            <PlusOutlined />
            添加一行
          </a-button>
        </div>

        <div class="items-head">
          <span class="col-name">产品名称</span>
          <span class="col-code">产品编码</span>
          <span class="col-sn">SN码(回车逐个添加)</span>
          <span class="col-del"></span>
        </div>

        <div v-for="(row, idx) in itemRows" :key="idx" class="batch-row">
          <a-input class="col-name" v-model:value="row.product_name" placeholder="产品名称" :maxlength="100" />
          <a-input class="col-code" v-model:value="row.product_code" placeholder="产品编码(可选)" :maxlength="100" />
          <div class="col-sn sn-cell">
            <a-tag v-for="sn in row.sn_codes" :key="sn" closable @close="removeSn(row, sn)">{{ sn }}</a-tag>
            <a-input
              v-model:value="row.snInput"
              class="sn-input"
              placeholder="输入SN码后回车"
              :maxlength="100"
              @press-enter="addSn(row)"
            />
          </div>
          <a-button class="col-del" type="link" danger @click="removeItemRow(idx)">
            <DeleteOutlined />
          </a-button>
        </div>
      </template>

      <!-- 备注 -->
      <a-form-item label="备注" name="remark">
        <a-textarea v-model:value="form.remark" placeholder="请输入备注(可选)" :rows="2" :maxlength="500" show-count />
      </a-form-item>
    </a-form>
  </a-modal>
</template>

<script setup lang="ts">
/**
 * 合同新建/编辑弹窗(按分类动态渲染字段组)
 * - 分类由父级页面固定传入,弹窗内不可改;编号服务端生成,编辑时只读展示
 * - 收入类:商务字段 + 发票要求/预结束日/预催款日期/是否开票 + 合同明细行
 * - 支出类:商务字段 + 汇款方式/是否收票;人力/资产/其他:极简登记
 * - 发票绑定不在表单内:创建后经详情抽屉操作行绑定
 * - 编辑时 items 整单替换明细,attachments 整组替换附件
 */
import { computed, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import type { CheckboxChangeEvent } from 'ant-design-vue/es/checkbox/interface';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import { DeleteOutlined, FileOutlined, PlusOutlined, UploadOutlined } from '@ant-design/icons-vue';
import { contractApi } from '@/api/contract';
import { fileApi } from '@/api/inventory';
import { useAuthStore } from '@/stores/auth';
import {
  CONTRACT_CATEGORY_LABELS,
  CONTRACT_SUB_TYPES,
  REMIT_TYPE_LABELS,
  ContractCategory,
  YesNo,
} from '@/types/contract';
import type { ContractCreatePayload, ContractListItem, ContractUpdatePayload } from '@/types/contract';
import { validateContractItems } from '@/utils/contract';
import type { ContractFormItemRow } from '@/utils/contract';

interface Props {
  /** 弹窗可见性(v-model:open) */
  open: boolean;
  /** 合同分类(页面固定传入,弹窗内不可改) */
  category: number;
  /** 编辑目标列表行,null 表示新建 */
  contract: ContractListItem | null;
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

/** 分类便捷判断 */
const isIncome = computed(() => props.category === ContractCategory.INCOME);
const isExpense = computed(() => props.category === ContractCategory.EXPENSE);
const isBiz = computed(() => isIncome.value || isExpense.value);

/** 是否编辑模式 */
const isEdit = computed(() => !!props.contract);

/** 弹窗标题 */
const modalTitle = computed(() =>
  isEdit.value
    ? `修改${CONTRACT_CATEGORY_LABELS[props.category]}合同`
    : `新建${CONTRACT_CATEGORY_LABELS[props.category]}合同`,
);

// ============ 表单状态 ============
const form = ref({
  sub_type: undefined as string | undefined,
  description: '',
  sign_date: dayjs() as Dayjs | null,
  counterparty: '',
  contact_name: '',
  contact_phone: '',
  prepay_amount: null as number | null,
  final_amount: null as number | null,
  total_amount: null as number | null,
  invoice_requirement: '',
  end_date: null as Dayjs | null,
  planned_end_date: null as Dayjs | null,
  remind_date: null as Dayjs | null,
  is_invoiced: YesNo.NO as number,
  remit_type: undefined as number | undefined,
  is_invoice_received: YesNo.NO as number,
  is_electronic: YesNo.NO as number,
  is_paper: YesNo.NO as number,
  remark: '',
});

/** 子类型下拉选项(按分类固定枚举) */
const subTypeOptions = computed(() =>
  (CONTRACT_SUB_TYPES[props.category] || []).map((label) => ({ label, value: label })),
);

/** 汇款方式下拉选项 */
const remitTypeOptions = Object.entries(REMIT_TYPE_LABELS).map(([value, label]) => ({
  label,
  value: Number(value),
}));

// ============ 附件上传 ============
interface UploadedFile {
  relationId: string;
  name: string;
  url: string;
}

const uploading = ref(false);
/** 本次已上传的附件(编辑时初始为详情回显的既有附件) */
const uploadedFiles = ref<UploadedFile[]>([]);

/** 单文件上限(MB,与后端上传接口限制一致) */
const MAX_FILE_SIZE = 10;

/**
 * 上传前校验并直传 MinIO:任意文件类型,单文件不超过10MB
 * 返回 false 阻止 a-upload 默认上传行为
 */
const handleUploadFile = async (file: File) => {
  if (file.size / 1024 / 1024 >= MAX_FILE_SIZE) {
    message.error(`文件大小不能超过 ${MAX_FILE_SIZE}MB`);
    return false;
  }
  uploading.value = true;
  try {
    const res = await fileApi.uploadFile(file);
    uploadedFiles.value.push({ relationId: res.relation_id, name: file.name, url: res.url });
  } catch {
    // 失败已由全局拦截器提示
  } finally {
    uploading.value = false;
  }
  return false;
};

/** 移除待提交附件(仅从前端列表移除,MinIO 文件不动) */
const removeAttachment = (idx: number) => {
  uploadedFiles.value.splice(idx, 1);
};

// ============ 合同明细(仅收入类) ============
/** 明细行本地结构(snInput 为录入中的 SN 草稿) */
interface ItemRow extends ContractFormItemRow {
  snInput: string;
}

const itemRows = ref<ItemRow[]>([]);

function createEmptyRow(): ItemRow {
  return { product_name: '', product_code: '', sn_codes: [], snInput: '' };
}

const addItemRow = () => {
  itemRows.value.push(createEmptyRow());
};

const removeItemRow = (idx: number) => {
  itemRows.value.splice(idx, 1);
};

/** 回车添加 SN 码(去空白/去重) */
const addSn = (row: ItemRow) => {
  const sn = row.snInput.trim();
  if (!sn) return;
  if (row.sn_codes.includes(sn)) {
    message.warning('该 SN 码已存在');
  } else {
    row.sn_codes.push(sn);
  }
  row.snInput = '';
};

const removeSn = (row: ItemRow, sn: string) => {
  row.sn_codes = row.sn_codes.filter((item) => item !== sn);
};

/** 行是否完全未填写(空行在提交时忽略) */
const isRowEmpty = (row: ItemRow) => !row.product_name.trim() && !row.product_code.trim() && row.sn_codes.length === 0;

/** 过滤掉空行后的有效明细行 */
const effectiveRows = computed(() => itemRows.value.filter((row) => !isRowEmpty(row)));

/** 明细行转提交结构 */
const buildItemsPayload = (rows: ItemRow[]) =>
  rows.map((row) => ({
    product_name: row.product_name.trim(),
    product_code: row.product_code.trim() || undefined,
    sn_codes: row.sn_codes.length ? row.sn_codes : undefined,
  }));

// ============ 提交 ============
const handleSubmit = async () => {
  if (!form.value.sign_date) {
    message.warning('请选择签订日期');
    return;
  }
  if (isBiz.value && !form.value.counterparty.trim()) {
    message.warning('请输入对方单位');
    return;
  }
  try {
    await formRef.value?.validate();
  } catch {
    return;
  }

  // 收入类明细:空行忽略,有效行前端校验
  let items: ContractCreatePayload['items'];
  if (isIncome.value && effectiveRows.value.length > 0) {
    const err = validateContractItems(effectiveRows.value);
    if (err) {
      message.warning(err);
      return;
    }
    items = buildItemsPayload(effectiveRows.value);
  }

  const userId = authStore.user?.user_id;
  if (!userId) {
    message.error('用户信息缺失,请重新登录后再试');
    return;
  }

  const dateOrNull = (d: Dayjs | null) => (d ? d.format('YYYY-MM-DD') : undefined);
  const amountOrNull = (v: number | null) => (v !== null ? v : undefined);

  loading.value = true;
  try {
    if (isEdit.value && props.contract) {
      const payload: ContractUpdatePayload = {
        user_id: userId,
        contract_id: props.contract.contract_id,
        sub_type: form.value.sub_type,
        description: form.value.description,
        sign_date: form.value.sign_date!.format('YYYY-MM-DD'),
        is_electronic: form.value.is_electronic,
        is_paper: form.value.is_paper,
        remark: form.value.remark || undefined,
        attachments: uploadedFiles.value.map((file) => file.relationId),
      };
      if (isBiz.value) {
        payload.counterparty = form.value.counterparty;
        payload.contact_name = form.value.contact_name || undefined;
        payload.contact_phone = form.value.contact_phone || undefined;
        payload.prepay_amount = amountOrNull(form.value.prepay_amount);
        payload.final_amount = amountOrNull(form.value.final_amount);
        payload.total_amount = amountOrNull(form.value.total_amount);
        payload.end_date = dateOrNull(form.value.end_date);
      }
      if (isIncome.value) {
        payload.invoice_requirement = form.value.invoice_requirement || undefined;
        payload.planned_end_date = dateOrNull(form.value.planned_end_date);
        payload.remind_date = dateOrNull(form.value.remind_date);
        payload.is_invoiced = form.value.is_invoiced;
        payload.items = items ?? [];
      }
      if (isExpense.value) {
        payload.remit_type = form.value.remit_type;
        payload.is_invoice_received = form.value.is_invoice_received;
      }

      const res = await contractApi.update(payload);
      if (res.result === 0) {
        message.success('修改成功');
        emit('update:open', false);
        emit('success');
      }
    } else {
      const payload: ContractCreatePayload = {
        user_id: userId,
        category: props.category,
        sub_type: form.value.sub_type,
        description: form.value.description,
        sign_date: form.value.sign_date!.format('YYYY-MM-DD'),
        is_electronic: form.value.is_electronic,
        is_paper: form.value.is_paper,
        remark: form.value.remark || undefined,
        attachments: uploadedFiles.value.length ? uploadedFiles.value.map((file) => file.relationId) : undefined,
      };
      if (isBiz.value) {
        payload.counterparty = form.value.counterparty;
        payload.contact_name = form.value.contact_name || undefined;
        payload.contact_phone = form.value.contact_phone || undefined;
        payload.prepay_amount = amountOrNull(form.value.prepay_amount);
        payload.final_amount = amountOrNull(form.value.final_amount);
        payload.total_amount = amountOrNull(form.value.total_amount);
        payload.end_date = dateOrNull(form.value.end_date);
      }
      if (isIncome.value) {
        payload.invoice_requirement = form.value.invoice_requirement || undefined;
        payload.planned_end_date = dateOrNull(form.value.planned_end_date);
        payload.remind_date = dateOrNull(form.value.remind_date);
        payload.is_invoiced = form.value.is_invoiced;
        payload.items = items;
      }
      if (isExpense.value) {
        payload.remit_type = form.value.remit_type;
        payload.is_invoice_received = form.value.is_invoice_received;
      }

      const res = await contractApi.create(payload);
      if (res.result === 0) {
        message.success(`新建成功,合同编号:${res.datas.contract_no}`);
        emit('update:open', false);
        emit('success');
      }
    }
  } catch {
    // 失败已由全局拦截器提示
  } finally {
    loading.value = false;
  }
};

const handleCancel = () => {
  emit('update:open', false);
};

// ============ 打开时初始化 ============
const resetForm = () => {
  form.value = {
    sub_type: undefined,
    description: '',
    sign_date: dayjs(),
    counterparty: '',
    contact_name: '',
    contact_phone: '',
    prepay_amount: null,
    final_amount: null,
    total_amount: null,
    invoice_requirement: '',
    end_date: null,
    planned_end_date: null,
    remind_date: null,
    is_invoiced: YesNo.NO,
    remit_type: undefined,
    is_invoice_received: YesNo.NO,
    is_electronic: YesNo.NO,
    is_paper: YesNo.NO,
    remark: '',
  };
  uploadedFiles.value = [];
  itemRows.value = [];
  formRef.value?.clearValidate();
};

/** 详情回显编辑表单 */
const fillForm = async (contractId: string) => {
  try {
    const res = await contractApi.detail(contractId);
    const detail = res.datas;
    form.value.sub_type = detail.sub_type ?? undefined;
    form.value.description = detail.description;
    form.value.sign_date = dayjs(detail.sign_date);
    form.value.is_electronic = detail.is_electronic;
    form.value.is_paper = detail.is_paper;
    form.value.remark = detail.remark || '';
    uploadedFiles.value = detail.attachments.map((file) => ({
      relationId: file.relation_id,
      name: file.file_name,
      url: file.url,
    }));
    if (detail.category === ContractCategory.INCOME || detail.category === ContractCategory.EXPENSE) {
      form.value.counterparty = detail.counterparty || '';
      form.value.contact_name = detail.contact_name || '';
      form.value.contact_phone = detail.contact_phone || '';
      form.value.prepay_amount = detail.prepay_amount !== null ? Number(detail.prepay_amount) : null;
      form.value.final_amount = detail.final_amount !== null ? Number(detail.final_amount) : null;
      form.value.total_amount = detail.total_amount !== null ? Number(detail.total_amount) : null;
      form.value.end_date = detail.end_date ? dayjs(detail.end_date) : null;
    }
    if (detail.category === ContractCategory.INCOME) {
      form.value.invoice_requirement = detail.invoice_requirement || '';
      form.value.planned_end_date = detail.planned_end_date ? dayjs(detail.planned_end_date) : null;
      form.value.remind_date = detail.remind_date ? dayjs(detail.remind_date) : null;
      form.value.is_invoiced = detail.is_invoiced ?? YesNo.NO;
      itemRows.value = (detail.items || []).map((item) => ({
        product_name: item.product_name,
        product_code: item.product_code || '',
        sn_codes: item.sn_codes ? [...item.sn_codes] : [],
        snInput: '',
      }));
    }
    if (detail.category === ContractCategory.EXPENSE) {
      form.value.remit_type = detail.remit_type ?? undefined;
      form.value.is_invoice_received = detail.is_invoice_received ?? YesNo.NO;
    }
  } catch {
    // 详情加载失败由拦截器提示,关闭弹窗避免提交脏数据
    emit('update:open', false);
  }
};

watch(
  () => props.open,
  (val) => {
    if (!val) return;
    resetForm();
    if (props.contract) {
      fillForm(props.contract.contract_id);
    } else if (isIncome.value) {
      addItemRow();
    }
  },
);
</script>

<style scoped lang="scss">
.no-alert {
  margin-bottom: 16px;
}

.attachment-list {
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.attachment-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;

  .attachment-name {
    max-width: 420px;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
}

.batch-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.batch-label {
  font-size: 14px;
  font-weight: 500;
  color: #52525b;
}

/* 明细行表头与数据行共用栅格 */
.items-head,
.batch-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.items-head {
  font-size: 12px;
  color: #71717a;
}

.col-name {
  flex: 1.2;
  min-width: 0;
}

.col-code {
  flex: 1;
  min-width: 0;
}

.col-sn {
  flex: 1.6;
  min-width: 0;
}

.sn-cell {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  padding: 2px 0;
}

.sn-input {
  width: 150px;
  height: 24px;
  font-size: 12px;
}

.col-del {
  flex-shrink: 0;
  padding: 0 8px;
}
</style>
