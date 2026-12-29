<template>
  <div class="page">
    <div class="page-head">
      <!-- 时间筛选:预设区间 + 自定义日期区间 -->
      <a-space :size="12" wrap>
        <a-radio-group v-model:value="preset" button-style="solid" @change="handlePresetChange">
          <a-radio-button value="week">本周</a-radio-button>
          <a-radio-button value="month">本月</a-radio-button>
          <a-radio-button value="quarter">本季度</a-radio-button>
          <a-radio-button value="year">本年</a-radio-button>
        </a-radio-group>
        <a-range-picker
          v-model:value="filterDateRange"
          format="YYYY-MM-DD"
          value-format="YYYY-MM-DD"
          @change="handleRangeChange"
        />
      </a-space>
    </div>

    <a-spin :spinning="loading">
      <!-- 三板块统计卡:点击下钻到对应列表页 -->
      <a-row :gutter="16" class="stat-row">
        <a-col :xs="24" :md="12" :xl="6">
          <a-card :bordered="false" class="stat-card" hoverable @click="goToList('/finance/invoice')">
            <div class="stat-title">进项发票</div>
            <div class="stat-amount">¥{{ formatAmount(stats?.invoice.input.total_amount) }}</div>
            <div class="stat-sub">{{ stats?.invoice.input.count ?? 0 }} 张</div>
          </a-card>
        </a-col>
        <a-col :xs="24" :md="12" :xl="6">
          <a-card :bordered="false" class="stat-card" hoverable @click="goToList('/finance/sales-invoice')">
            <div class="stat-title">销项发票</div>
            <div class="stat-amount">¥{{ formatAmount(stats?.invoice.output.total_amount) }}</div>
            <div class="stat-sub">{{ stats?.invoice.output.count ?? 0 }} 张</div>
          </a-card>
        </a-col>
        <a-col :xs="24" :md="12" :xl="6">
          <a-card :bordered="false" class="stat-card" hoverable @click="goToList('/finance/expense')">
            <div class="stat-title">支出(费用单)</div>
            <div class="stat-amount">¥{{ formatAmount(stats?.expense.total_amount) }}</div>
            <div class="stat-sub">{{ stats?.expense.count ?? 0 }} 单</div>
          </a-card>
        </a-col>
        <a-col :xs="24" :md="12" :xl="6">
          <a-card :bordered="false" class="stat-card" hoverable @click="goToList('/sales/order', true)">
            <div class="stat-title">收入(销售订单)</div>
            <div class="stat-amount">¥{{ formatAmount(stats?.income.order_amount) }}</div>
            <div class="stat-sub-line">
              <span>已收款 ¥{{ formatAmount(stats?.income.received_amount) }}</span>
              <span>未收款 ¥{{ formatAmount(stats?.income.unreceived_amount) }}</span>
              <span>{{ stats?.income.order_count ?? 0 }} 单</span>
            </div>
          </a-card>
        </a-col>
      </a-row>

      <!-- 趋势图 + 分类拆分 -->
      <a-row :gutter="16">
        <a-col :xs="24" :xl="16">
          <a-card :bordered="false" class="trend-card" title="收支趋势">
            <template #extra>粒度:{{ trendGranularityLabel }}</template>
            <div ref="chartEl" class="trend-chart"></div>
          </a-card>
        </a-col>
        <a-col :xs="24" :xl="8">
          <a-card :bordered="false" class="breakdown-card" title="分类统计">
            <div class="breakdown-section">
              <div class="breakdown-title">进项发票按用途</div>
              <div v-if="purposeItems.length === 0" class="breakdown-empty">暂无数据</div>
              <div
                v-for="item in purposeItems"
                :key="`purpose-${item.invoice_purpose ?? 'none'}`"
                class="breakdown-row"
              >
                <span class="breakdown-label">{{ item.label }}</span>
                <span class="breakdown-amount">¥{{ formatAmount(item.total_amount) }}</span>
                <span class="breakdown-count">{{ item.count }} 张</span>
              </div>
            </div>
            <a-divider class="breakdown-divider" />
            <div class="breakdown-section">
              <div class="breakdown-title">支出按分类</div>
              <div v-if="categoryItems.length === 0" class="breakdown-empty">暂无数据</div>
              <div v-for="item in categoryItems" :key="`category-${item.category ?? 'none'}`" class="breakdown-row">
                <span class="breakdown-label">{{ item.label }}</span>
                <span class="breakdown-amount">¥{{ formatAmount(item.total_amount) }}</span>
                <span class="breakdown-count">{{ item.count }} 单</span>
              </div>
            </div>
          </a-card>
        </a-col>
      </a-row>
    </a-spin>
  </div>
</template>

<script setup lang="ts">
/**
 * 数据看板页:发票(进销项+用途拆分)/支出(合计+分类拆分)/收入(订单收款)汇总展示
 * - 时间筛选:本周/本月/本季度/本年预设 + 自定义日期区间,默认本月
 * - 趋势图:收入/支出/进项/销项四条序列,粒度由服务端按区间跨度自适应
 * - 统计卡点击下钻到对应列表页并携带当前区间(订单按创建时间口径)
 */
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import * as echarts from 'echarts/core';
import { LineChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { EChartsCoreOption } from 'echarts/core';
import { dashboardApi } from '@/api/dashboard';
import { formatAmount, resolveDashboardRange } from '@/utils/dashboard';
import type { DashboardDatePreset } from '@/utils/dashboard';
import type { DashboardStatsData } from '@/types/dashboard';
import { INVOICE_PURPOSE_LABELS } from '@/types/invoice';
import { EXPENSE_CATEGORY_LABELS } from '@/types/expense';

// echarts 按需注册:折线图 + 坐标系/提示框/图例 + Canvas 渲染器
echarts.use([LineChart, GridComponent, TooltipComponent, LegendComponent, CanvasRenderer]);

const router = useRouter();

// ============ 页面状态 ============
const loading = ref(false);
const stats = ref<DashboardStatsData>();
/** 当前时间预设(custom 表示用户已选择自定义区间,预设按钮全部取消高亮) */
const preset = ref<DashboardDatePreset>('month');
/** 统计日期区间,[start_date, end_date],YYYY-MM-DD */
const filterDateRange = ref<[string, string]>();

// ============ 趋势图 ============
const chartEl = ref<HTMLDivElement>();
let chart: ReturnType<typeof echarts.init> | null = null;

/** 趋势分组粒度展示文案 */
const trendGranularityLabel = computed(() => (stats.value?.trend.granularity === 'month' ? '按月' : '按天'));

/** 进项发票用途拆分行(补充展示文案,空用途归「未分类」) */
const purposeItems = computed(() =>
  (stats.value?.invoice.by_purpose ?? []).map((item) => ({
    ...item,
    label:
      item.invoice_purpose === null || item.invoice_purpose === undefined
        ? '未分类'
        : INVOICE_PURPOSE_LABELS[item.invoice_purpose] || '未分类',
  })),
);

/** 支出分类拆分行(补充展示文案,空分类归「未分类」) */
const categoryItems = computed(() =>
  (stats.value?.expense.by_category ?? []).map((item) => ({
    ...item,
    label:
      item.category === null || item.category === undefined
        ? '未分类'
        : EXPENSE_CATEGORY_LABELS[item.category] || '未分类',
  })),
);

/**
 * 初始化/刷新趋势图:单图四条金额序列,图例可点击显隐
 */
const renderChart = () => {
  const trend = stats.value?.trend;
  if (!chartEl.value || !trend) return;
  if (!chart) {
    chart = echarts.init(chartEl.value);
  }
  const option: EChartsCoreOption = {
    tooltip: { trigger: 'axis' },
    // 图例显式钉在顶部(echarts 6 默认在底部,会与 x 轴日期标签重叠)
    legend: { data: ['收入', '支出', '进项发票', '销项发票'], top: 0, left: 'center' },
    grid: { left: 72, right: 24, top: 48, bottom: 36 },
    xAxis: { type: 'category', boundaryGap: false, data: trend.buckets },
    yAxis: { type: 'value' },
    series: [
      { name: '收入', type: 'line', smooth: true, data: trend.income },
      { name: '支出', type: 'line', smooth: true, data: trend.expense },
      { name: '进项发票', type: 'line', smooth: true, data: trend.invoice_input },
      { name: '销项发票', type: 'line', smooth: true, data: trend.invoice_output },
    ],
  };
  chart.setOption(option, true);
};

/** 窗口尺寸变化时重绘图表 */
const handleResize = () => {
  chart?.resize();
};

/** 加载看板统计并刷新趋势图 */
const loadStats = async () => {
  const range = filterDateRange.value;
  if (!range?.[0] || !range?.[1]) return;
  loading.value = true;
  try {
    const res = await dashboardApi.stats({ start_date: range[0], end_date: range[1] });
    stats.value = res.datas;
    renderChart();
  } catch {
    // 错误已由全局拦截器提示
  } finally {
    loading.value = false;
  }
};

/** 切换预设:解析区间后重新查询 */
const handlePresetChange = () => {
  if (preset.value === 'custom') return;
  const range = resolveDashboardRange(preset.value);
  filterDateRange.value = [range.start_date, range.end_date];
  loadStats();
};

/** 自定义区间变更:起止齐全时按自定义查询;清空时回落到本月预设 */
const handleRangeChange = () => {
  const range = filterDateRange.value;
  if (range?.[0] && range?.[1]) {
    preset.value = 'custom';
    loadStats();
    return;
  }
  preset.value = 'month';
  const fallback = resolveDashboardRange('month');
  filterDateRange.value = [fallback.start_date, fallback.end_date];
  loadStats();
};

/**
 * 下钻到对应列表页并携带当前统计区间
 *
 * @param path 列表页路由
 * @param useCreateTime 订单列表按创建时间口径携带参数(看板收入按订单创建时间统计)
 */
const goToList = (path: string, useCreateTime = false) => {
  const range = filterDateRange.value;
  if (!range?.[0] || !range?.[1]) return;
  const query = useCreateTime
    ? { create_start_date: range[0], create_end_date: range[1] }
    : { start_date: range[0], end_date: range[1] };
  router.push({ path, query });
};

onMounted(() => {
  window.addEventListener('resize', handleResize);
  // 默认统计本月
  const range = resolveDashboardRange('month');
  filterDateRange.value = [range.start_date, range.end_date];
  loadStats();
});

onUnmounted(() => {
  window.removeEventListener('resize', handleResize);
  chart?.dispose();
  chart = null;
});
</script>

<style scoped lang="scss">
.stat-row {
  margin-bottom: 16px;
  margin-top: 16px;
}

.stat-card {
  cursor: pointer;

  .stat-title {
    color: rgba(0, 0, 0, 0.45);
    font-size: 14px;
  }

  .stat-amount {
    margin-top: 8px;
    font-size: 26px;
    font-weight: 600;
  }

  .stat-sub {
    margin-top: 4px;
    color: rgba(0, 0, 0, 0.45);
    font-size: 13px;
  }

  .stat-sub-line {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    margin-top: 4px;
    color: rgba(0, 0, 0, 0.45);
    font-size: 13px;
  }
}

.trend-card {
  margin-bottom: 16px;
}

.trend-chart {
  height: 320px;
}

.breakdown-card {
  margin-bottom: 16px;

  .breakdown-section {
    .breakdown-title {
      margin-bottom: 8px;
      font-weight: 600;
    }

    .breakdown-empty {
      color: rgba(0, 0, 0, 0.35);
      font-size: 13px;
    }

    .breakdown-row {
      display: flex;
      gap: 8px;
      align-items: center;
      padding: 6px 0;
      font-size: 13px;

      .breakdown-label {
        flex: 1;
      }

      .breakdown-amount {
        font-variant-numeric: tabular-nums;
      }

      .breakdown-count {
        min-width: 52px;
        color: rgba(0, 0, 0, 0.45);
        text-align: right;
      }
    }
  }

  .breakdown-divider {
    margin: 12px 0;
  }
}
</style>
