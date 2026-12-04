<template>
  <div class="page">
    <div class="page-head">
      <!-- 筛选条件与查询/重置 -->
      <a-space :size="12" wrap>
        <a-input
          v-model:value="filterKeyword"
          placeholder="客户名称/联系方式"
          style="width: 220px"
          allow-clear
          @press-enter="handleSearch"
        />

        <!-- 显示已停用开关:打开后查询停用列表,可恢复客户 -->
        <a-switch
          v-model:checked="showDisabled"
          checked-children="显示已停用"
          un-checked-children="正常客户"
          @change="handleSearch"
        />

        <a-button type="primary" @click="handleSearch">查询</a-button>
        <a-button @click="handleReset">重置</a-button>
        <!-- 新建客户入口 -->
        <a-button type="primary" @click="openForm(null)">
          <template #icon><PlusOutlined /></template>
          新建客户
        </a-button>
      </a-space>
    </div>

    <a-card :bordered="false" class="table-card">
      <a-table
        :columns="columns"
        :data-source="records"
        :loading="loading"
        :pagination="{
          current: pageIndex,
          pageSize,
          total,
          showSizeChanger: true,
          showTotal: (t: number) => `共 ${t} 条`,
          onChange: handlePageChange,
        }"
        bordered
        :row-key="(record: Customer) => record.customer_id"
        :scroll="{ x: 'max-content' }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'address'">{{ record.address || '-' }}</template>

          <template v-else-if="column.key === 'remark'">{{ record.remark || '-' }}</template>

          <template v-else-if="column.key === 'status'">
            <a-tag :color="record.status === CustomerStatus.NORMAL ? 'success' : 'default'">
              {{ CUSTOMER_STATUS_LABELS[record.status] || '-' }}
            </a-tag>
          </template>

          <template v-else-if="column.key === 'action'">
            <a-space :size="0">
              <a-button type="link" size="small" @click="openForm(record as Customer)">修改</a-button>
              <!-- 停用/启用:无物理删除,停用后不出现在新建报价单的客户下拉中 -->
              <a-popconfirm
                v-if="record.status === CustomerStatus.NORMAL"
                title="确定要停用此客户吗？"
                ok-text="停用"
                cancel-text="取消"
                placement="left"
                @confirm="handleUpdateStatus(record as Customer, CustomerStatus.DISABLED)"
              >
                <a-button type="link" size="small" danger>停用</a-button>
              </a-popconfirm>
              <a-button
                v-else
                type="link"
                size="small"
                @click="handleUpdateStatus(record as Customer, CustomerStatus.NORMAL)"
              >
                启用
              </a-button>
            </a-space>
          </template>
        </template>
      </a-table>
    </a-card>

    <!-- 新建/修改客户弹窗 -->
    <CustomerFormModal v-model:open="formOpen" :customer="formTarget" @success="loadList" />
  </div>
</template>

<script setup lang="ts">
/**
 * 客户档案列表页:分页查询 + 关键字筛选(名称/电话) + 显示已停用开关
 * 入口:新建/修改(弹窗)、停用(popconfirm)/启用
 * 业务规则:无物理删除;停用客户不出现在新建报价单的下拉中,历史报价单快照不受影响
 */
import { onMounted, ref } from 'vue';
import { message } from 'ant-design-vue';
import { PlusOutlined } from '@ant-design/icons-vue';
import { customerApi } from '@/api/customer';
import { CUSTOMER_STATUS_LABELS, CustomerStatus } from '@/types/quotation';
import type { Customer, CustomerListQuery } from '@/types/quotation';
import CustomerFormModal from '@/components/customer/CustomerFormModal.vue';

const columns = [
  { title: '客户名称', dataIndex: 'customer_name', key: 'customer_name', width: 220, ellipsis: true },
  { title: '联系人', dataIndex: 'contact_name', key: 'contact_name', width: 110 },
  { title: '联系方式', dataIndex: 'contact_phone', key: 'contact_phone', width: 140 },
  { title: '客户地址', key: 'address', width: 200, ellipsis: true },
  { title: '备注', key: 'remark', width: 160, ellipsis: true },
  { title: '状态', key: 'status', width: 90 },
  { title: '创建时间', dataIndex: 'create_time', key: 'create_time', width: 170 },
  { title: '操作', key: 'action', width: 130, fixed: 'right' as const },
];

// ============ 列表状态 ============
const loading = ref(false);
const records = ref<Customer[]>([]);
const pageIndex = ref(1);
const pageSize = ref(10);
const total = ref(0);

// ============ 筛选状态 ============
const filterKeyword = ref('');
/** 显示已停用开关:打开后查询 status=2 停用列表(可恢复) */
const showDisabled = ref(false);

/** 加载客户列表(服务端分页);翻页/筛选/刷新共用 */
const loadList = async () => {
  loading.value = true;
  try {
    const query: CustomerListQuery = {
      pageIndex: pageIndex.value,
      pageSize: pageSize.value,
      status: showDisabled.value ? CustomerStatus.DISABLED : CustomerStatus.NORMAL,
    };
    const keyword = filterKeyword.value.trim();
    if (keyword) {
      query.keyword = keyword;
    }

    const res = await customerApi.list(query);
    records.value = res.datas.items || [];
    total.value = res.datas.total || 0;
  } catch {
    // 错误已由全局拦截器提示
  } finally {
    loading.value = false;
  }
};

/** 查询(重置页码) */
const handleSearch = () => {
  pageIndex.value = 1;
  loadList();
};

/** 重置筛选条件并刷新 */
const handleReset = () => {
  filterKeyword.value = '';
  showDisabled.value = false;
  pageIndex.value = 1;
  loadList();
};

const handlePageChange = (page: number, size: number) => {
  pageIndex.value = page;
  pageSize.value = size;
  loadList();
};

// ============ 新建/修改弹窗 ============
const formOpen = ref(false);
/** 编辑目标客户,null 表示新建 */
const formTarget = ref<Customer | null>(null);

const openForm = (record: Customer | null) => {
  formTarget.value = record;
  formOpen.value = true;
};

/** 停用/启用客户 */
const handleUpdateStatus = async (record: Customer, status: number) => {
  try {
    await customerApi.updateStatus({ customer_id: record.customer_id, status });
    message.success(status === CustomerStatus.NORMAL ? '已启用' : '已停用');
    loadList();
  } catch {
    // 错误已由全局拦截器提示
  }
};

onMounted(() => {
  loadList();
});
</script>

<style scoped lang="scss">
.page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

/* 头部布局:筛选条件与操作按钮 */
.page-head {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
}

.table-card {
  border-radius: 12px;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
}

.table-card :deep(.ant-card-body) {
  padding: 0;
}

.table-card :deep(.ant-table-tbody > tr:hover > td) {
  background: #dce8f5;
}
</style>
