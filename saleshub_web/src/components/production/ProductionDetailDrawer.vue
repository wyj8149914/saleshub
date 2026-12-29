<template>
  <a-drawer
    :open="open"
    :title="detail ? `生产订单详情 - ${detail.production_no}` : '生产订单详情'"
    width="900px"
    :mask-closable="!loading"
    @close="emit('update:open', false)"
  >
    <a-spin :spinning="loading">
      <template v-if="detail">
        <!-- 基本信息 -->
        <a-descriptions :column="3" bordered size="small" class="block">
          <a-descriptions-item label="生产订单编号">{{ detail.production_no }}</a-descriptions-item>
          <a-descriptions-item label="关联销售订单">{{ detail.sales_order_no }}</a-descriptions-item>
          <a-descriptions-item label="生产状态">
            <a-tag :color="PRODUCTION_STATUS_COLORS[detail.production_status] || 'default'">
              {{ PRODUCTION_STATUS_LABELS[detail.production_status] || '-' }}
            </a-tag>
          </a-descriptions-item>
          <a-descriptions-item label="创建时间" :span="2">{{ detail.create_time }}</a-descriptions-item>
          <a-descriptions-item label="备注">
            {{ detail.remark || '-' }}
          </a-descriptions-item>
        </a-descriptions>

        <!-- 产品行 -->
        <div class="section-title">产品清单</div>
        <a-table
          :columns="itemColumns"
          :data-source="detail.items"
          :pagination="false"
          size="small"
          bordered
          row-key="item_id"
          class="block"
        />

        <!-- 生产步骤 -->
        <div class="section-title">
          生产步骤
          <a-button v-if="isAdmin && statusEditable" type="link" size="small" @click="addStepOpen = true">
            <PlusOutlined />
            添加步骤
          </a-button>
        </div>

        <div class="steps-list block">
          <div
            v-for="(step, index) in detail.steps"
            :key="step.step_id"
            class="step-card"
            :class="{ 'step-card-done': step.is_completed === 2 }"
          >
            <div class="step-head">
              <span class="step-index">{{ index + 1 }}</span>
              <span class="step-name">{{ step.step_name }}</span>
              <a-tag
                :color="
                  step.step_type === StepType.BOM ? 'orange' : step.step_type === StepType.MAKE ? 'blue' : 'default'
                "
              >
                {{ STEP_TYPE_LABELS[step.step_type] }}
              </a-tag>
              <a-tag
                v-if="step.step_type === StepType.MAKE && step.make_type"
                :color="step.make_type === MakeType.OUTSOURCED ? 'volcano' : 'green'"
              >
                {{ MAKE_TYPE_LABELS[step.make_type] }}
              </a-tag>
              <a-tag v-if="step.add_todo === 2" color="purple">待办</a-tag>
              <span class="step-status">
                <a-tag v-if="step.is_completed === 2" color="success">已完成 {{ step.completed_time || '' }}</a-tag>
                <a-tag v-else-if="isCurrentStep(index)" color="processing">进行中</a-tag>
                <a-tag v-else color="default">等待前序</a-tag>
              </span>
              <span class="step-actions">
                <a-button
                  v-if="step.is_completed !== 2 && canOperateStep(step) && statusEditable"
                  type="link"
                  size="small"
                  @click="openStepEdit(step)"
                >
                  编辑
                </a-button>
                <a-popconfirm
                  v-if="step.is_completed !== 2 && canOperateStep(step) && statusEditable"
                  title="确认完成该步骤?"
                  @confirm="handleCompleteStep(step)"
                >
                  <a-button type="link" size="small">完成</a-button>
                </a-popconfirm>
                <a-popconfirm
                  v-if="isAdmin && step.is_completed !== 2 && statusEditable"
                  title="确认删除该步骤?"
                  @confirm="handleDeleteStep(step)"
                >
                  <a-button type="link" size="small" danger>删除</a-button>
                </a-popconfirm>
              </span>
            </div>
            <div class="step-meta">
              <span>截止日期:{{ step.deadline || '-' }}</span>
              <span>负责人:{{ step.owner_name || '-' }}</span>
              <template v-if="step.step_type === StepType.MAKE">
                <span v-if="step.supplier_note">供应商:{{ step.supplier_note }}</span>
              </template>
            </div>

            <!-- 备料BOM步骤:BOM清单 + 补充零件 -->
            <div v-if="step.step_type === StepType.BOM" class="bom-block">
              <div class="bom-title">BOM 零件清单(按产品行展开)</div>
              <a-table
                :columns="bomColumns"
                :data-source="detail.bom_items"
                :pagination="false"
                size="small"
                bordered
                :row-key="(r: BomRow) => `${r.product_name}-${r.item_id}-${r.spec_id}`"
              />
              <div class="bom-title">补充零件(查漏)</div>
              <a-table
                :columns="materialColumns"
                :data-source="stepMaterialsOf(step.step_id)"
                :pagination="false"
                size="small"
                bordered
                row-key="material_id"
              >
                <template #bodyCell="{ column, record }">
                  <template v-if="column.key === 'action'">
                    <a-popconfirm
                      v-if="canOperateStep(step) && statusEditable && step.is_completed !== 2"
                      title="确认删除该补充零件?"
                      @confirm="handleDeleteStepMaterial(record as StepMaterialRow)"
                    >
                      <a-button type="link" size="small" danger>删除</a-button>
                    </a-popconfirm>
                    <span v-else>-</span>
                  </template>
                </template>
              </a-table>
              <MaterialAddRow
                v-if="canOperateStep(step) && statusEditable && step.is_completed !== 2"
                class="material-add"
                @submit="(payload) => handleAddStepMaterial(step, payload)"
              />
            </div>
          </div>
          <a-empty v-if="detail.steps.length === 0" description="暂无生产步骤" />
        </div>

        <!-- 检验/包装阶段安排(整阶段一份设置,可提前配置;检验项不单独设置) -->
        <div class="section-title">阶段安排</div>
        <div class="phase-list block">
          <div class="phase-card">
            <span class="phase-name">检验</span>
            <a-tag v-if="detail.inspection_setting.add_todo === 2" color="purple">待办</a-tag>
            <span class="phase-meta">
              <span>截止日期:{{ detail.inspection_setting.deadline || '-' }}</span>
              <span>负责人:{{ detail.inspection_setting.owner_name || '-' }}</span>
            </span>
            <a-button
              v-if="canEditPhase(ProductionPhase.INSPECTION)"
              type="link"
              size="small"
              @click="openPhaseSetting(ProductionPhase.INSPECTION)"
            >
              设置
            </a-button>
          </div>
          <div class="phase-card">
            <span class="phase-name">包装</span>
            <a-tag v-if="detail.package_setting.add_todo === 2" color="purple">待办</a-tag>
            <span class="phase-meta">
              <span>截止日期:{{ detail.package_setting.deadline || '-' }}</span>
              <span>负责人:{{ detail.package_setting.owner_name || '-' }}</span>
            </span>
            <a-button
              v-if="canEditPhase(ProductionPhase.PACKAGE)"
              type="link"
              size="small"
              @click="openPhaseSetting(ProductionPhase.PACKAGE)"
            >
              设置
            </a-button>
          </div>
        </div>

        <!-- 检验阶段(进入检验后展示) -->
        <template v-if="showInspection">
          <div class="section-title">
            检验
            <a-tag v-if="detail.inspection_completed_time" color="success">
              检验完成 {{ detail.inspection_completed_time }}
            </a-tag>
            <template v-else-if="isAdmin && detail.production_status === ProductionStatus.INSPECTING">
              <a-popconfirm title="确认完成检验?须全部检验项合格" @confirm="handleCompleteInspection">
                <a-button type="link" size="small">完成检验</a-button>
              </a-popconfirm>
              <a-button type="link" size="small" @click="openInspectionAdd">
                <PlusOutlined />
                添加检验项
              </a-button>
            </template>
          </div>
          <a-table
            :columns="inspectionColumns"
            :data-source="detail.inspections"
            :pagination="false"
            size="small"
            bordered
            row-key="inspection_id"
            class="block"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'is_passed'">
                <a-select
                  v-if="isAdmin && detail.production_status === ProductionStatus.INSPECTING"
                  :value="record.is_passed"
                  style="width: 96px"
                  :options="inspectResultOptions"
                  @change="(v: SelectValue) => handleJudge(record as InspectionRow, v as number)"
                />
                <a-tag
                  v-else
                  :color="
                    record.is_passed === InspectResult.PASSED
                      ? 'success'
                      : record.is_passed === InspectResult.FAILED
                        ? 'error'
                        : 'default'
                  "
                >
                  {{ INSPECT_RESULT_LABELS[record.is_passed] }}
                </a-tag>
              </template>
              <template v-else-if="column.key === 'remark'">
                <a-input
                  v-if="isAdmin && detail.production_status === ProductionStatus.INSPECTING"
                  :value="record.remark ?? ''"
                  placeholder="备注(不合格时必填)"
                  :maxlength="500"
                  @blur="
                    (e: FocusEvent) => handleRemarkSave(record as InspectionRow, (e.target as HTMLInputElement).value)
                  "
                />
                <span v-else>{{ record.remark || '-' }}</span>
              </template>
              <template v-else-if="column.key === 'action'">
                <a-popconfirm
                  v-if="isAdmin && detail.production_status === ProductionStatus.INSPECTING"
                  title="确认删除该检验项?"
                  @confirm="handleDeleteInspection(record as InspectionRow)"
                >
                  <a-button type="link" size="small" danger>删除</a-button>
                </a-popconfirm>
                <span v-else>-</span>
              </template>
            </template>
          </a-table>
        </template>

        <!-- 包装阶段(进入包装后展示) -->
        <template v-if="showPackage">
          <div class="section-title">
            包装
            <a-tag v-if="detail.package_completed_time" color="success">
              包装完成 {{ detail.package_completed_time }}
            </a-tag>
            <template v-else-if="isAdmin && detail.production_status === ProductionStatus.PACKAGING">
              <a-popconfirm title="确认完成包装?" @confirm="handleCompletePackage">
                <a-button type="link" size="small">完成包装</a-button>
              </a-popconfirm>
            </template>
            <!-- 待出库:手动执行订单零件出库(仅 admin) -->
            <a-button
              v-if="isAdmin && detail.production_status === ProductionStatus.AWAIT_SHIP"
              type="primary"
              size="small"
              @click="stockOutOpen = true"
            >
              出库
            </a-button>
          </div>
          <a-table
            :columns="materialColumns"
            :data-source="detail.package_materials"
            :pagination="false"
            size="small"
            bordered
            row-key="material_id"
            class="block"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'action'">
                <a-popconfirm
                  v-if="isAdmin && detail.production_status === ProductionStatus.PACKAGING"
                  title="确认删除该包装材料?"
                  @confirm="handleDeletePackageMaterial(record as MaterialRow)"
                >
                  <a-button type="link" size="small" danger>删除</a-button>
                </a-popconfirm>
                <span v-else>-</span>
              </template>
            </template>
          </a-table>
          <MaterialAddRow
            v-if="isAdmin && detail.production_status === ProductionStatus.PACKAGING"
            class="material-add block"
            @submit="handleAddPackageMaterial"
          />
        </template>
      </template>
      <a-empty v-else-if="!loading" description="生产订单不存在或已删除" />
    </a-spin>

    <!-- 编辑步骤弹窗 -->
    <StepEditModal
      v-model:open="stepEditOpen"
      :step="stepEditTarget"
      :production-no="detail?.production_no"
      :user-options="userOptions"
      @success="loadDetail"
    />

    <!-- 检验/包装阶段设置弹窗 -->
    <PhaseSettingModal
      v-model:open="phaseSettingOpen"
      :phase="phaseSettingTarget"
      :production-id="productionId"
      :production-no="detail?.production_no"
      :setting="
        phaseSettingTarget === ProductionPhase.INSPECTION
          ? detail?.inspection_setting ?? null
          : detail?.package_setting ?? null
      "
      :user-options="userOptions"
      @success="loadDetail"
    />

    <!-- 订单出库弹窗(待出库状态;出库成功后刷新详情) -->
    <ProductionStockOutModal v-model:open="stockOutOpen" :production-id="productionId" @success="loadDetail" />

    <!-- 添加步骤弹窗 -->
    <a-modal
      :open="addStepOpen"
      title="添加生产步骤"
      :confirm-loading="addStepLoading"
      :mask-closable="false"
      width="420px"
      ok-text="添加"
      cancel-text="取消"
      @ok="handleAddStep"
      @cancel="addStepOpen = false"
    >
      <a-form layout="vertical">
        <a-form-item label="步骤名称" required>
          <a-input v-model:value="addStepForm.step_name" placeholder="如:老化测试" :maxlength="50" />
        </a-form-item>
        <a-form-item label="步骤类型" required>
          <a-radio-group v-model:value="addStepForm.step_type">
            <a-radio :value="StepType.NORMAL">普通</a-radio>
            <a-radio :value="StepType.BOM">备料BOM</a-radio>
            <a-radio :value="StepType.MAKE">制备</a-radio>
          </a-radio-group>
        </a-form-item>
        <a-form-item label="截止日期(可选)">
          <a-date-picker
            v-model:value="addStepForm.deadline"
            style="width: 100%"
            format="YYYY-MM-DD"
            value-format="YYYY-MM-DD"
          />
        </a-form-item>
        <a-form-item label="负责人(可选)">
          <UserSelect v-model:value="addStepForm.owner_user_id" :multiple="false" :user-options="userOptions" />
        </a-form-item>
      </a-form>
    </a-modal>

    <!-- 添加检验项弹窗 -->
    <a-modal
      :open="inspectionAddOpen"
      title="添加检验项"
      :confirm-loading="inspectionAddLoading"
      :mask-closable="false"
      width="420px"
      ok-text="添加"
      cancel-text="取消"
      @ok="handleAddInspection"
      @cancel="inspectionAddOpen = false"
    >
      <a-form layout="vertical">
        <a-form-item label="检验项名称" required>
          <a-input v-model:value="inspectionAddForm.item_name" placeholder="如:老化测试" :maxlength="100" />
        </a-form-item>
        <a-form-item label="判定基准(可选)">
          <a-textarea
            v-model:value="inspectionAddForm.criteria"
            placeholder="判定基准说明"
            :rows="3"
            :maxlength="500"
          />
        </a-form-item>
      </a-form>
    </a-modal>
  </a-drawer>
</template>

<script setup lang="ts">
/**
 * 生产订单详情抽屉
 * 展示产品行、生产步骤(串行,含编辑/完成/删除/备料BOM查漏)、检验项判定、包装材料;
 * 操作权限对齐后端:模板外结构性调整与检验/包装限 admin,步骤操作限负责人或 admin
 */
import { computed, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import type { SelectValue } from 'ant-design-vue/es/select';
import { PlusOutlined } from '@ant-design/icons-vue';
import { productionApi } from '@/api/production';
import {
  INSPECT_RESULT_LABELS,
  InspectResult,
  MAKE_TYPE_LABELS,
  MakeType,
  PRODUCTION_STATUS_COLORS,
  PRODUCTION_STATUS_LABELS,
  ProductionPhase,
  ProductionStatus,
  STEP_TYPE_LABELS,
  StepType,
} from '@/types/production';
import type {
  BomRow,
  InspectionRow,
  MaterialRow,
  ProductionDetail,
  ProductionStep,
  StepMaterialRow,
} from '@/types/production';
import { useAuthStore } from '@/stores/auth';
import MaterialAddRow from './MaterialAddRow.vue';
import StepEditModal from './StepEditModal.vue';
import PhaseSettingModal from './PhaseSettingModal.vue';
import ProductionStockOutModal from './ProductionStockOutModal.vue';

interface UserOption {
  label: string;
  value: string;
}

interface Props {
  /** 抽屉可见性(v-model:open) */
  open: boolean;
  /** 目标生产订单 ID */
  productionId: string;
  /** 缓存的全量用户选项(负责人下拉) */
  userOptions?: UserOption[];
}

const props = withDefaults(defineProps<Props>(), {
  userOptions: undefined,
});

interface Emits {
  (e: 'update:open', value: boolean): void;
}

const emit = defineEmits<Emits>();
const authStore = useAuthStore();
const isAdmin = computed(() => authStore.isAdmin);

const loading = ref(false);
const detail = ref<ProductionDetail | null>(null);

// ============ 权限与阶段判断 ============

/** 是否可调整步骤结构(待生产/生产中) */
const statusEditable = computed(() => {
  if (!detail.value) return false;
  const s = detail.value.production_status;
  return s === ProductionStatus.PENDING || s === ProductionStatus.IN_PRODUCTION;
});

/** 是否已进入检验(含后续阶段) */
const showInspection = computed(() => {
  if (!detail.value) return false;
  const s = detail.value.production_status;
  return s !== ProductionStatus.PENDING && s !== ProductionStatus.IN_PRODUCTION && s !== ProductionStatus.CANCELLED;
});

/** 是否已进入包装(含后续阶段) */
const showPackage = computed(() => {
  if (!detail.value) return false;
  const s = detail.value.production_status;
  return s === ProductionStatus.PACKAGING || s === ProductionStatus.AWAIT_SHIP || s === ProductionStatus.SHIPPED;
});

/** 是否当前步骤(第一个未完成步骤) */
const isCurrentStep = (index: number) => {
  if (!detail.value) return false;
  const steps = detail.value.steps;
  const firstPending = steps.findIndex((s) => s.is_completed !== 2);
  return index === firstPending;
};

/** 步骤操作权限:负责人或 admin(后端兜底校验) */
const canOperateStep = (step: ProductionStep) => {
  return isAdmin.value || (step.owner_user_id && step.owner_user_id === authStore.user?.user_id);
};

// ============ 数据加载 ============

const loadDetail = async () => {
  if (!props.productionId) return;
  loading.value = true;
  try {
    const res = await productionApi.detail(props.productionId);
    detail.value = res.result === 0 ? res.datas : null;
  } catch {
    detail.value = null;
  } finally {
    loading.value = false;
  }
};

watch(
  () => [props.open, props.productionId],
  ([open]) => {
    if (open && props.productionId) {
      detail.value = null;
      loadDetail();
    }
  },
);

// ============ 步骤操作 ============

const stepEditOpen = ref(false);

// ============ 订单出库(待出库状态) ============
const stockOutOpen = ref(false);
const stepEditTarget = ref<ProductionStep | null>(null);

const openStepEdit = (step: ProductionStep) => {
  stepEditTarget.value = step;
  stepEditOpen.value = true;
};

const handleCompleteStep = async (step: ProductionStep) => {
  if (!authStore.user) return;
  try {
    const res = await productionApi.completeStep({
      user_id: authStore.user.user_id,
      step_id: step.step_id,
    });
    if (res.result === 0) {
      message.success('步骤已完成');
      loadDetail();
    } else {
      message.error(res.msg || '操作失败');
    }
  } catch {
    // 错误已由全局拦截器提示
  }
};

const handleDeleteStep = async (step: ProductionStep) => {
  if (!authStore.user) return;
  try {
    const res = await productionApi.deleteStep({
      user_id: authStore.user.user_id,
      step_id: step.step_id,
    });
    if (res.result === 0) {
      message.success('已删除');
      loadDetail();
    } else {
      message.error(res.msg || '删除失败');
    }
  } catch {
    // 错误已由全局拦截器提示
  }
};

// 添加步骤
const addStepOpen = ref(false);
const addStepLoading = ref(false);
const addStepForm = ref<{
  step_name: string;
  step_type: StepType;
  deadline?: string;
  owner_user_id?: string;
}>({ step_name: '', step_type: StepType.NORMAL, deadline: undefined, owner_user_id: undefined });

const handleAddStep = async () => {
  if (!authStore.user || !detail.value) return;
  if (!addStepForm.value.step_name.trim()) {
    message.warning('请输入步骤名称');
    return;
  }
  addStepLoading.value = true;
  try {
    const res = await productionApi.addStep({
      user_id: authStore.user.user_id,
      production_id: detail.value.production_id,
      step_name: addStepForm.value.step_name.trim(),
      step_type: addStepForm.value.step_type,
      deadline: addStepForm.value.deadline,
      owner_user_id: addStepForm.value.owner_user_id,
    });
    if (res.result === 0) {
      message.success('已添加');
      addStepOpen.value = false;
      addStepForm.value = { step_name: '', step_type: StepType.NORMAL, deadline: undefined, owner_user_id: undefined };
      loadDetail();
    } else {
      message.error(res.msg || '添加失败');
    }
  } catch {
    // 错误已由全局拦截器提示
  } finally {
    addStepLoading.value = false;
  }
};

// ============ 检验/包装阶段安排 ============

/** 阶段设置弹窗可见性与目标阶段 */
const phaseSettingOpen = ref(false);
const phaseSettingTarget = ref<ProductionPhase>(ProductionPhase.INSPECTION);

/**
 * 阶段设置可编辑窗口(仅 admin,后端兜底校验):
 * 检验阶段设置到检验中为止、包装阶段设置到包装中为止(可提前配置,阶段完成后待办已自动完结)
 */
const canEditPhase = (phase: ProductionPhase) => {
  if (!isAdmin.value || !detail.value) return false;
  const s = detail.value.production_status;
  return phase === ProductionPhase.INSPECTION
    ? s === ProductionStatus.PENDING || s === ProductionStatus.IN_PRODUCTION || s === ProductionStatus.INSPECTING
    : s === ProductionStatus.PENDING ||
        s === ProductionStatus.IN_PRODUCTION ||
        s === ProductionStatus.INSPECTING ||
        s === ProductionStatus.PACKAGING;
};

const openPhaseSetting = (phase: ProductionPhase) => {
  phaseSettingTarget.value = phase;
  phaseSettingOpen.value = true;
};

// ============ 备料补充零件 ============

/** 某步骤的补充零件列表 */
const stepMaterialsOf = (stepId: string): StepMaterialRow[] =>
  detail.value?.step_materials.filter((m) => m.step_id === stepId) ?? [];

const handleAddStepMaterial = async (
  step: ProductionStep,
  payload: { item_id: string; spec_id: string; quantity: number },
) => {
  if (!authStore.user) return;
  try {
    const res = await productionApi.addStepMaterial({
      user_id: authStore.user.user_id,
      step_id: step.step_id,
      ...payload,
    });
    if (res.result === 0) {
      message.success('已添加');
      loadDetail();
    } else {
      message.error(res.msg || '添加失败');
    }
  } catch {
    // 错误已由全局拦截器提示
  }
};

const handleDeleteStepMaterial = async (row: StepMaterialRow) => {
  if (!authStore.user) return;
  try {
    const res = await productionApi.deleteStepMaterial({
      user_id: authStore.user.user_id,
      material_id: row.material_id,
    });
    if (res.result === 0) {
      message.success('已删除');
      loadDetail();
    } else {
      message.error(res.msg || '删除失败');
    }
  } catch {
    // 错误已由全局拦截器提示
  }
};

// ============ 检验 ============

const inspectResultOptions = [
  { label: INSPECT_RESULT_LABELS[InspectResult.UNJUDGED], value: InspectResult.UNJUDGED },
  { label: INSPECT_RESULT_LABELS[InspectResult.PASSED], value: InspectResult.PASSED },
  { label: INSPECT_RESULT_LABELS[InspectResult.FAILED], value: InspectResult.FAILED },
];

const handleJudge = async (row: InspectionRow, value: number) => {
  if (!authStore.user) return;
  try {
    const res = await productionApi.updateInspection({
      user_id: authStore.user.user_id,
      inspection_id: row.inspection_id,
      is_passed: value,
    });
    if (res.result === 0) {
      loadDetail();
    } else {
      message.error(res.msg || '保存失败');
    }
  } catch {
    // 错误已由全局拦截器提示
  }
};

const handleRemarkSave = async (row: InspectionRow, remark: string) => {
  if (!authStore.user || remark === (row.remark ?? '')) return;
  try {
    const res = await productionApi.updateInspection({
      user_id: authStore.user.user_id,
      inspection_id: row.inspection_id,
      remark: remark || undefined,
    });
    if (res.result === 0) {
      loadDetail();
    } else {
      message.error(res.msg || '保存失败');
    }
  } catch {
    // 错误已由全局拦截器提示
  }
};

const inspectionAddOpen = ref(false);
const inspectionAddLoading = ref(false);
const inspectionAddForm = ref<{ item_name: string; criteria: string }>({ item_name: '', criteria: '' });

const openInspectionAdd = () => {
  inspectionAddForm.value = { item_name: '', criteria: '' };
  inspectionAddOpen.value = true;
};

const handleAddInspection = async () => {
  if (!authStore.user || !detail.value) return;
  if (!inspectionAddForm.value.item_name.trim()) {
    message.warning('请输入检验项名称');
    return;
  }
  inspectionAddLoading.value = true;
  try {
    const res = await productionApi.addInspection({
      user_id: authStore.user.user_id,
      production_id: detail.value.production_id,
      item_name: inspectionAddForm.value.item_name.trim(),
      criteria: inspectionAddForm.value.criteria || undefined,
    });
    if (res.result === 0) {
      message.success('已添加');
      inspectionAddOpen.value = false;
      loadDetail();
    } else {
      message.error(res.msg || '添加失败');
    }
  } catch {
    // 错误已由全局拦截器提示
  } finally {
    inspectionAddLoading.value = false;
  }
};

const handleDeleteInspection = async (row: InspectionRow) => {
  if (!authStore.user) return;
  try {
    const res = await productionApi.deleteInspection({
      user_id: authStore.user.user_id,
      inspection_id: row.inspection_id,
    });
    if (res.result === 0) {
      message.success('已删除');
      loadDetail();
    } else {
      message.error(res.msg || '删除失败');
    }
  } catch {
    // 错误已由全局拦截器提示
  }
};

const handleCompleteInspection = async () => {
  if (!authStore.user || !detail.value) return;
  try {
    const res = await productionApi.completeInspection({
      user_id: authStore.user.user_id,
      production_id: detail.value.production_id,
    });
    if (res.result === 0) {
      message.success('检验完成,进入包装');
      loadDetail();
    } else {
      message.error(res.msg || '操作失败');
    }
  } catch {
    // 错误已由全局拦截器提示
  }
};

// ============ 包装 ============

const handleAddPackageMaterial = async (payload: { item_id: string; spec_id: string; quantity: number }) => {
  if (!authStore.user || !detail.value) return;
  try {
    const res = await productionApi.addPackageMaterial({
      user_id: authStore.user.user_id,
      production_id: detail.value.production_id,
      ...payload,
    });
    if (res.result === 0) {
      message.success('已添加');
      loadDetail();
    } else {
      message.error(res.msg || '添加失败');
    }
  } catch {
    // 错误已由全局拦截器提示
  }
};

const handleDeletePackageMaterial = async (row: MaterialRow) => {
  if (!authStore.user) return;
  try {
    const res = await productionApi.deletePackageMaterial({
      user_id: authStore.user.user_id,
      material_id: row.material_id,
    });
    if (res.result === 0) {
      message.success('已删除');
      loadDetail();
    } else {
      message.error(res.msg || '删除失败');
    }
  } catch {
    // 错误已由全局拦截器提示
  }
};

const handleCompletePackage = async () => {
  if (!authStore.user || !detail.value) return;
  try {
    const res = await productionApi.completePackage({
      user_id: authStore.user.user_id,
      production_id: detail.value.production_id,
    });
    if (res.result === 0) {
      message.success('包装完成,进入待出库');
      loadDetail();
    } else {
      message.error(res.msg || '操作失败');
    }
  } catch {
    // 错误已由全局拦截器提示
  }
};

// ============ 表格列定义 ============

const itemColumns = [
  { title: '产品名称', dataIndex: 'product_name', key: 'product_name', ellipsis: true },
  { title: '生产数量', dataIndex: 'quantity', key: 'quantity', width: 100, align: 'right' as const },
];

/**
 * BOM 清单「产品」列合并跨度(与 bom_items 行序对齐):
 * 同名产品连续行的首行取 rowSpan=连续行数,其余行 rowSpan=0(单元格隐藏)
 */
const bomProductSpans = computed(() => {
  const rows = detail.value?.bom_items ?? [];
  return rows.map((row, idx) => {
    if (idx > 0 && rows[idx - 1]?.product_name === row.product_name) {
      return 0;
    }
    let span = 1;
    for (let j = idx + 1; j < rows.length && rows[j]?.product_name === row.product_name; j++) {
      span++;
    }
    return span;
  });
});

const bomColumns = [
  {
    title: '产品',
    dataIndex: 'product_name',
    key: 'product_name',
    width: 140,
    ellipsis: true,
    // 同名产品的连续行在「产品」列合并为一格
    customCell: (_record: BomRow, index: number | undefined) => ({
      rowSpan: index === undefined ? 1 : (bomProductSpans.value[index] ?? 1),
    }),
  },
  { title: '零件', dataIndex: 'item_name', key: 'item_name', ellipsis: true },
  { title: '规格', dataIndex: 'spec', key: 'spec', width: 120, ellipsis: true },
  {
    title: '单台用量',
    dataIndex: 'quantity_per_product',
    key: 'quantity_per_product',
    width: 90,
    align: 'right' as const,
  },
  { title: '需求数量', dataIndex: 'quantity_total', key: 'quantity_total', width: 90, align: 'right' as const },
];

const materialColumns = [
  { title: '零件', dataIndex: 'item_name', key: 'item_name', ellipsis: true },
  { title: '规格', dataIndex: 'spec', key: 'spec', width: 150, ellipsis: true },
  { title: '数量', dataIndex: 'quantity', key: 'quantity', width: 80, align: 'right' as const },
  { title: '操作', key: 'action', width: 80 },
];

const inspectionColumns = [
  { title: '检验项', dataIndex: 'item_name', key: 'item_name', width: 130, ellipsis: true },
  { title: '判定基准', dataIndex: 'criteria', key: 'criteria', ellipsis: true },
  { title: '判定', key: 'is_passed', width: 110 },
  { title: '备注', key: 'remark', width: 220 },
  { title: '操作', key: 'action', width: 80 },
];
</script>

<style scoped lang="scss">
.block {
  margin-bottom: 16px;
}

.section-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  font-size: 14px;
  font-weight: 600;
  color: #18181b;
}

/* 步骤卡片列表 */
.steps-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.step-card {
  padding: 10px 12px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
}

.step-card-done {
  background: #f6ffed;
  border-color: #b7eb8f;
}

.step-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.step-index {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: #1677ff;
  color: #fff;
  font-size: 12px;
  flex-shrink: 0;
}

.step-card-done .step-index {
  background: #52c41a;
}

.step-name {
  font-weight: 600;
}

.step-status {
  margin-left: auto;
}

.step-actions {
  display: flex;
  align-items: center;
}

.step-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  margin-top: 6px;
  padding-left: 30px;
  font-size: 12px;
  color: #52525b;
}

.bom-block {
  margin-top: 10px;
  padding-left: 30px;
}

/* 检验/包装阶段安排卡片 */
.phase-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.phase-card {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
}

.phase-name {
  font-weight: 600;
  flex-shrink: 0;
}

.phase-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  font-size: 12px;
  color: #52525b;
}

.phase-card .ant-btn {
  margin-left: auto;
}

.bom-title {
  margin: 8px 0 4px;
  font-size: 12px;
  font-weight: 500;
  color: #52525b;
}

.material-add {
  margin-top: 8px;
}
</style>
