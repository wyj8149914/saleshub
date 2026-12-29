import { createRouter, createWebHistory } from 'vue-router';
import type { RouteRecordRaw } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import { ContractCategory } from '@/types/contract';

// 功能开发中占位页:未实现的菜单项统一复用,页面标题取路由 meta.title
const UnderConstruction = () => import('@/views/placeholder/UnderConstruction.vue');

const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('@/views/LoginPage.vue'),
    meta: { public: true, title: '登录' },
  },
  {
    path: '/',
    redirect: '/login',
  },
  {
    // 数据看板:发票/支出/收入经营汇总(登录后默认落地页)
    path: '/dashboard',
    component: () => import('@/layouts/DefaultLayout.vue'),
    meta: { requiresAuth: true, title: '数据看板' },
    children: [
      {
        path: '',
        name: 'DashboardStats',
        component: () => import('@/views/dashboard/DashboardStats.vue'),
        meta: { title: '数据看板' },
      },
    ],
  },
  {
    path: '/inventory',
    component: () => import('@/layouts/DefaultLayout.vue'),
    redirect: '/inventory/products',
    meta: { requiresAuth: true, title: '库存管理' },
    children: [
      {
        path: 'products',
        name: 'ProductList',
        component: () => import('@/views/ProductList.vue'),
        meta: { title: '产品管理' },
      },
      {
        path: 'items',
        name: 'InventoryList',
        component: () => import('@/views/inventory/InventoryList.vue'),
        meta: { title: '零件管理' },
      },
      {
        path: 'stock-in',
        name: 'StockIn',
        component: () => import('@/views/inventory/StockIn.vue'),
        meta: { title: '入库管理' },
      },
      {
        path: 'stock-out',
        name: 'StockOut',
        component: () => import('@/views/inventory/StockOut.vue'),
        meta: { title: '出库管理' },
      },
      {
        path: 'stock-check',
        name: 'StockCheck',
        component: () => import('@/views/inventory/StockCheck.vue'),
        meta: { title: '盘点管理' },
      },
      {
        path: 'history',
        name: 'StockHistory',
        component: () => import('@/views/inventory/StockHistory.vue'),
        meta: { title: '库存历史' },
      },
      {
        path: 'warehouse',
        name: 'WarehouseList',
        component: () => import('@/views/inventory/WarehouseList.vue'),
        meta: { title: '仓库管理' },
      },
    ],
  },
  {
    // 流程管理:流程预览/经验记录已实现,其余为占位页
    path: '/process',
    component: () => import('@/layouts/DefaultLayout.vue'),
    redirect: '/process/regulations',
    meta: { requiresAuth: true, title: '流程管理' },
    children: [
      {
        path: 'regulations',
        name: 'RegulationList',
        component: UnderConstruction,
        meta: { title: '管理条例' },
      },
      {
        path: 'preview',
        name: 'ProcessPreview',
        component: () => import('@/views/process/ProcessPreview.vue'),
        meta: { title: '流程预览' },
      },
      {
        path: 'experience',
        name: 'ExperienceList',
        component: () => import('@/views/process/ExperienceRecord.vue'),
        meta: { title: '经验记录' },
      },
    ],
  },
  {
    // 市场调研:占位页
    path: '/market-research',
    component: () => import('@/layouts/DefaultLayout.vue'),
    meta: { requiresAuth: true, title: '市场调研' },
    children: [
      {
        path: '',
        name: 'MarketResearch',
        component: UnderConstruction,
        meta: { title: '市场调研' },
      },
    ],
  },
  {
    // 研发管理:占位页
    path: '/rd',
    component: () => import('@/layouts/DefaultLayout.vue'),
    meta: { requiresAuth: true, title: '研发管理' },
    children: [
      {
        path: '',
        name: 'RdManagement',
        component: UnderConstruction,
        meta: { title: '研发管理' },
      },
    ],
  },
  {
    // 营销管理:占位页
    path: '/marketing',
    component: () => import('@/layouts/DefaultLayout.vue'),
    meta: { requiresAuth: true, title: '营销管理' },
    children: [
      {
        path: '',
        name: 'MarketingManagement',
        component: UnderConstruction,
        meta: { title: '营销管理' },
      },
    ],
  },
  {
    // 销售管理:订单管理复用原业财管理下的销售订单页面
    path: '/sales',
    component: () => import('@/layouts/DefaultLayout.vue'),
    redirect: '/sales/quote',
    meta: { requiresAuth: true, title: '销售管理' },
    children: [
      {
        path: 'customer',
        name: 'CustomerList',
        component: () => import('@/views/sale/CustomerList.vue'),
        meta: { title: '客户管理' },
      },
      {
        path: 'quote',
        name: 'QuoteList',
        component: () => import('@/views/sale/QuoteList.vue'),
        meta: { title: '报价单' },
      },
      {
        path: 'order',
        name: 'SalesOrderList',
        component: () => import('@/views/sale/SalesOrderList.vue'),
        meta: { title: '订单管理' },
      },
    ],
  },
  {
    // 生产管理:生产订单(生成制作/检验/包装共用列表组件,固定状态过滤不同)+步骤/检验模板管理
    path: '/production',
    component: () => import('@/layouts/DefaultLayout.vue'),
    redirect: '/production/making',
    meta: { requiresAuth: true, title: '生产管理' },
    children: [
      {
        path: 'making',
        name: 'ProductionMaking',
        component: () => import('@/views/production/ProductionOrderList.vue'),
        meta: { title: '生产制作' },
      },
      {
        path: 'inspection',
        name: 'ProductionInspection',
        component: () => import('@/views/production/ProductionOrderList.vue'),
        props: { fixedStatusList: [3] },
        meta: { title: '检验' },
      },
      {
        path: 'packaging',
        name: 'ProductionPackaging',
        component: () => import('@/views/production/ProductionOrderList.vue'),
        props: { fixedStatusList: [4, 5] },
        meta: { title: '包装' },
      },
      {
        path: 'making-steps',
        name: 'ProductionMakingSteps',
        component: () => import('@/views/production/StepTemplateList.vue'),
        meta: { title: '生产步骤', requiresAdmin: true },
      },
      {
        path: 'inspection-steps',
        name: 'ProductionInspectionSteps',
        component: () => import('@/views/production/InspectionTemplateList.vue'),
        meta: { title: '检验步骤', requiresAdmin: true },
      },
    ],
  },
  {
    // 业财管理:进项发票即原发票管理,销项发票为占位页
    path: '/finance',
    component: () => import('@/layouts/DefaultLayout.vue'),
    redirect: '/finance/invoice',
    meta: { requiresAuth: true, title: '业财管理' },
    children: [
      {
        path: 'invoice',
        name: 'InvoiceList',
        component: () => import('@/views/finance/InvoiceList.vue'),
        meta: { title: '进项发票' },
      },
      {
        path: 'expense',
        name: 'ExpenseList',
        component: () => import('@/views/finance/ExpenseList.vue'),
        meta: { title: '支出费用' },
      },
      {
        path: 'sales-invoice',
        name: 'SalesInvoiceList',
        component: () => import('@/views/finance/SalesInvoiceList.vue'),
        meta: { title: '销项发票' },
      },
    ],
  },
  {
    path: '/todo',
    component: () => import('@/layouts/DefaultLayout.vue'),
    redirect: '/todo/list',
    meta: { requiresAuth: true, title: '待办管理' },
    children: [
      {
        path: 'list',
        name: 'TodoList',
        component: () => import('@/views/todo/TodoList.vue'),
        meta: { title: '待办事项' },
      },
      {
        path: 'type',
        name: 'TodoTypeList',
        component: () => import('@/views/todo/TodoTypeList.vue'),
        meta: { title: '待办类型' },
      },
      {
        // 周期待办:周期模板管理(仅管理员),生成的实例在待办事项列表处理
        path: 'recurring',
        name: 'RecurringTodoList',
        component: () => import('@/views/todo/RecurringTodoList.vue'),
        meta: { title: '周期待办', requiresAdmin: true },
      },
    ],
  },
  {
    // 合同管理:五个分类页面共用 ContractList 组件,按分类参数化
    path: '/contract',
    component: () => import('@/layouts/DefaultLayout.vue'),
    redirect: '/contract/income',
    meta: { requiresAuth: true, title: '合同管理' },
    children: [
      {
        path: 'income',
        name: 'IncomeContractList',
        component: () => import('@/views/contract/ContractList.vue'),
        props: { category: ContractCategory.INCOME },
        meta: { title: '收入合同' },
      },
      {
        path: 'expense',
        name: 'ExpenseContractList',
        component: () => import('@/views/contract/ContractList.vue'),
        props: { category: ContractCategory.EXPENSE },
        meta: { title: '支出合同' },
      },
      {
        path: 'labor',
        name: 'LaborContractList',
        component: () => import('@/views/contract/ContractList.vue'),
        props: { category: ContractCategory.LABOR },
        meta: { title: '人力合同' },
      },
      {
        path: 'asset',
        name: 'AssetContractList',
        component: () => import('@/views/contract/ContractList.vue'),
        props: { category: ContractCategory.ASSET },
        meta: { title: '资产合同' },
      },
      {
        path: 'other',
        name: 'OtherContractList',
        component: () => import('@/views/contract/ContractList.vue'),
        props: { category: ContractCategory.OTHER },
        meta: { title: '其他合同' },
      },
    ],
  },
  {
    // 售后管理:占位页
    path: '/after-sales',
    component: () => import('@/layouts/DefaultLayout.vue'),
    meta: { requiresAuth: true, title: '售后管理' },
    children: [
      {
        path: '',
        name: 'AfterSales',
        component: UnderConstruction,
        meta: { title: '售后管理' },
      },
    ],
  },
  {
    path: '/system',
    component: () => import('@/layouts/DefaultLayout.vue'),
    redirect: '/system/users',
    meta: { requiresAuth: true, title: '系统管理' },
    children: [
      {
        path: 'users',
        name: 'UserList',
        component: () => import('@/views/system/UserList.vue'),
        meta: { title: '用户管理', requiresAdmin: true },
      },
      {
        path: 'login-logs',
        name: 'LoginLogList',
        component: () => import('@/views/system/LoginLogList.vue'),
        meta: { title: '登录日志', requiresAdmin: true },
      },
      {
        path: 'operation-logs',
        name: 'OperationLogList',
        component: () => import('@/views/system/OperationLogList.vue'),
        meta: { title: '操作日志', requiresAdmin: true },
      },
    ],
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'NotFound',
    component: () => import('@/views/NotFound.vue'),
  },
];

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
});

router.beforeEach((to) => {
  const authStore = useAuthStore();
  if (to.meta.requiresAuth && !authStore.isLoggedIn) {
    return { name: 'Login', query: { redirect: to.fullPath } };
  }
  // admin 专属路由:非管理员访问时重定向回首页
  if (to.meta.requiresAdmin && !authStore.isAdmin) {
    return { path: '/inventory/products' };
  }
  // if (to.name === 'Login' && authStore.isLoggedIn) {
  //     return { path: '/inventory/items' }
  // }
  return true;
});

router.afterEach((to) => {
  const appTitle = '库存管理系统';
  const pageTitle = to.meta?.title || '库存管理系统';
  document.title = `${pageTitle} - ${appTitle}`;
});

export default router;
