<template>
  <div class="app-layout" :class="{ 'is-mobile': isMobileDevice, 'is-collapsed': isSidebarCollapsed }">
    <!-- 移动端隐藏侧边栏 -->
    <aside v-if="!isMobileDevice" class="sidebar">
      <div class="sidebar-bg">
        <div class="sidebar-grid"></div>
        <div class="sidebar-glow"></div>
      </div>

      <div class="sidebar-header">
        <span class="logo-mark">
          <svg viewBox="0 0 32 32" width="26" height="26">
            <rect x="2" y="2" width="13" height="13" rx="3" fill="currentColor" />
            <rect x="17" y="2" width="13" height="13" rx="3" fill="currentColor" opacity="0.5" />
            <rect x="2" y="17" width="13" height="13" rx="3" fill="currentColor" opacity="0.5" />
            <rect x="17" y="17" width="13" height="13" rx="3" fill="currentColor" opacity="0.85" />
          </svg>
        </span>
        <span class="logo-text">SalesHub</span>
      </div>

      <nav class="sidebar-menu">
        <template v-for="item in visibleMenuItems" :key="item.label">
          <template v-if="item.children">
            <button
              type="button"
              class="menu-item menu-item-parent"
              :class="{ 'menu-item-contains-active': containsActive(item) }"
              :aria-expanded="expandedMap[item.label]"
              :title="isSidebarCollapsed ? item.label : undefined"
              @click="handleParentClick(item)"
            >
              <component :is="item.icon" v-if="item.icon" class="menu-icon" />
              <span class="menu-label">{{ item.label }}</span>
              <DownOutlined class="menu-chevron" :class="{ 'menu-chevron-open': expandedMap[item.label] }" />
            </button>
            <div v-show="expandedMap[item.label]" class="menu-submenu">
              <router-link
                v-for="child in item.children"
                :key="child.path"
                :to="child.path!"
                class="menu-item menu-item-child"
                active-class="menu-item-active"
              >
                <component :is="child.icon" v-if="child.icon" class="menu-icon" />
                <span class="menu-label">{{ child.label }}</span>
              </router-link>
            </div>
          </template>

          <router-link
            v-else
            :to="item.path!"
            class="menu-item"
            active-class="menu-item-active"
            :title="isSidebarCollapsed ? item.label : undefined"
          >
            <component :is="item.icon" v-if="item.icon" class="menu-icon" />
            <span class="menu-label">{{ item.label }}</span>
          </router-link>
        </template>
      </nav>

      <div class="sidebar-footer">
        <span>SalesHub Inventory Platform</span>
        <span>© 2026</span>
      </div>
    </aside>

    <header class="topbar">
      <div class="topbar-left">
        <!-- 侧边栏收起/展开切换 -->
        <button
          type="button"
          class="sidebar-toggle"
          :title="isSidebarCollapsed ? '展开菜单' : '收起菜单'"
          @click="toggleSidebar"
        >
          <MenuUnfoldOutlined v-if="isSidebarCollapsed" />
          <MenuFoldOutlined v-else />
        </button>
        <h1 class="page-title">{{ currentTitle }}</h1>
      </div>

      <div class="topbar-actions">
        <button type="button" class="version-badge" title="查看更新日志" @click="openChangelog">
          <InfoCircleOutlined class="version-icon" />
          <span class="version-text">v{{ appVersion }}</span>
          <span class="version-label">更新日志</span>
        </button>

        <div class="user-area">
          <div class="user-info">
            <div class="user-avatar" :aria-label="displayName">{{ userInitial }}</div>
            <div class="user-meta">
              <span class="user-name">{{ displayName }}</span>
              <span class="user-role">{{ roleLabel }}</span>
            </div>
          </div>

          <a-button class="logout-btn" @click="handleLogout">
            <template #icon>
              <LogoutOutlined />
            </template>
            <span class="logout-label">退出登录</span>
          </a-button>
        </div>
      </div>
    </header>

    <main class="content">
      <router-view />
    </main>

    <a-modal
      v-model:open="changelogVisible"
      title="更新日志"
      :footer="null"
      width="860px"
      wrap-class-name="changelog-modal-wrap"
      class="changelog-modal"
      destroy-on-close
    >
      <iframe :src="changelogEmbedUrl" class="changelog-iframe" title="SalesHub 更新日志" />
    </a-modal>
  </div>
</template>

<script setup lang="ts">
/**
 * 主框架布局：左侧菜单 + 顶部栏 + 主内容区
 * 通过 CSS Grid Areas 实现，sidebar / topbar / content 三块独立布局
 * 设计 token 与 Login.vue 共享，确保品牌一致
 */
import { computed, reactive, ref, watch, onMounted, onUnmounted } from 'vue';
import type { Component } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Modal, message } from 'ant-design-vue';
import {
  AppstoreOutlined,
  DatabaseOutlined,
  DashboardOutlined,
  DownOutlined,
  LogoutOutlined,
  BlockOutlined,
  ImportOutlined,
  ExportOutlined,
  AuditOutlined,
  LoginOutlined,
  HistoryOutlined,
  InfoCircleOutlined,
  HomeOutlined,
  AccountBookOutlined,
  FileDoneOutlined,
  PayCircleOutlined,
  OrderedListOutlined,
  SettingOutlined,
  TeamOutlined,
  CheckSquareOutlined,
  TagsOutlined,
  ClockCircleOutlined,
  ApartmentOutlined,
  BookOutlined,
  EyeOutlined,
  BulbOutlined,
  LineChartOutlined,
  ExperimentOutlined,
  NotificationOutlined,
  ShoppingOutlined,
  ProfileOutlined,
  ToolOutlined,
  BuildOutlined,
  SafetyCertificateOutlined,
  GiftOutlined,
  UnorderedListOutlined,
  CheckCircleOutlined,
  ReconciliationOutlined,
  FileProtectOutlined,
  DollarOutlined,
  WalletOutlined,
  PropertySafetyOutlined,
  FolderOutlined,
  CustomerServiceOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
} from '@ant-design/icons-vue';
import { useAuthStore } from '@/stores/auth';
import { APP_VERSION, CHANGELOG_EMBED_URL } from '@/constants/app';
import { isMobile, onDeviceChange } from '@/utils/device';

interface MenuItem {
  path?: string;
  label: string;
  icon?: Component;
  children?: MenuItem[];
  /** 仅管理员可见(如系统管理;子级同样支持) */
  adminOnly?: boolean;
}

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();
const appVersion = APP_VERSION;
const changelogEmbedUrl = CHANGELOG_EMBED_URL;
const changelogVisible = ref(false);

// 移动端状态追踪
const isMobileDevice = ref(isMobile());
let cleanupDeviceChange: (() => void) | null = null;

onMounted(() => {
  cleanupDeviceChange = onDeviceChange((mobile) => {
    isMobileDevice.value = mobile;
  });
});

onUnmounted(() => {
  cleanupDeviceChange?.();
});

function openChangelog() {
  changelogVisible.value = true;
}

/**
 * 菜单配置：无 children 为一级菜单（直接跳路由），含 children 为可展开父级
 * 「库存预警」路由保留（直接访问 URL 仍可用），但菜单不展示
 */
const menuItems: MenuItem[] = [
  { path: '/dashboard', label: '数据看板', icon: DashboardOutlined },
  {
    label: '流程管理',
    icon: ApartmentOutlined,
    children: [
      { path: '/process/regulations', label: '管理条例', icon: BookOutlined },
      { path: '/process/preview', label: '流程预览', icon: EyeOutlined },
      { path: '/process/experience', label: '经验记录', icon: BulbOutlined },
    ],
  },
  { path: '/market-research', label: '市场调研', icon: LineChartOutlined },
  { path: '/rd', label: '研发管理', icon: ExperimentOutlined },
  { path: '/marketing', label: '营销管理', icon: NotificationOutlined },
  { path: '/inventory/products', label: '产品管理', icon: AppstoreOutlined },
  {
    label: '待办管理',
    icon: CheckSquareOutlined,
    children: [
      { path: '/todo/list', label: '待办事项', icon: CheckSquareOutlined },
      { path: '/todo/type', label: '待办类型', icon: TagsOutlined },
      // 周期模板仅管理员维护,生成的实例在待办事项列表处理
      { path: '/todo/recurring', label: '周期待办', icon: ClockCircleOutlined, adminOnly: true },
    ],
  },
  {
    label: '销售管理',
    icon: ShoppingOutlined,
    children: [
      { path: '/sales/customer', label: '客户管理', icon: TeamOutlined },
      { path: '/sales/quote', label: '报价单', icon: ProfileOutlined },
      { path: '/sales/order', label: '订单管理', icon: OrderedListOutlined },
    ],
  },
  {
    label: '生产管理',
    icon: ToolOutlined,
    children: [
      { path: '/production/making', label: '生产制作', icon: BuildOutlined },
      { path: '/production/inspection', label: '检验', icon: SafetyCertificateOutlined },
      { path: '/production/packaging', label: '包装', icon: GiftOutlined },
      { path: '/production/making-steps', label: '生产步骤', icon: UnorderedListOutlined },
      { path: '/production/inspection-steps', label: '检验步骤', icon: CheckCircleOutlined },
    ],
  },
  {
    label: '业财管理',
    icon: AccountBookOutlined,
    children: [
      { path: '/finance/expense', label: '支出费用', icon: PayCircleOutlined },
      { path: '/finance/invoice', label: '进项发票', icon: FileDoneOutlined },
      { path: '/finance/sales-invoice', label: '销项发票', icon: ReconciliationOutlined },
    ],
  },
  {
    label: '库存管理',
    icon: DatabaseOutlined,
    children: [
      { path: '/inventory/items', label: '零件管理', icon: BlockOutlined },
      { path: '/inventory/warehouse', label: '仓库管理', icon: HomeOutlined },
      { path: '/inventory/stock-in', label: '入库管理', icon: ImportOutlined },
      { path: '/inventory/stock-out', label: '出库管理', icon: ExportOutlined },
      { path: '/inventory/stock-check', label: '盘点管理', icon: AuditOutlined },
      { path: '/inventory/history', label: '库存历史', icon: HistoryOutlined },
    ],
  },
  {
    label: '合同管理',
    icon: FileProtectOutlined,
    children: [
      { path: '/contract/income', label: '收入合同', icon: DollarOutlined },
      { path: '/contract/expense', label: '支出合同', icon: WalletOutlined },
      { path: '/contract/labor', label: '人力合同', icon: TeamOutlined },
      { path: '/contract/asset', label: '资产合同', icon: PropertySafetyOutlined },
      { path: '/contract/other', label: '其他合同', icon: FolderOutlined },
    ],
  },
  { path: '/after-sales', label: '售后管理', icon: CustomerServiceOutlined },
  {
    label: '系统管理',
    icon: SettingOutlined,
    adminOnly: true,
    children: [
      { path: '/system/users', label: '用户管理', icon: TeamOutlined },
      { path: '/system/login-logs', label: '登录日志', icon: LoginOutlined },
      { path: '/system/operation-logs', label: '操作日志', icon: AuditOutlined },
    ],
  },
];

/** 按角色过滤后的菜单:adminOnly 项(一级及二级)仅管理员可见 */
const visibleMenuItems = computed(() =>
  menuItems
    .filter((item) => !item.adminOnly || authStore.isAdmin)
    .map((item) =>
      item.children
        ? {
            ...item,
            children: item.children.filter((child) => !child.adminOnly || authStore.isAdmin),
          }
        : item,
    ),
);

// 顶栏标题兜底：部分路由未配置 meta.title，按路由 name 匹配中文名
const routeTitleMap: Record<string, string> = {
  ProductList: '产品管理',
  InventoryList: '零件管理',
  StockIn: '入库管理',
  StockOut: '出库管理',
  StockCheck: '盘点管理',
  StockHistory: '库存历史',
  StockWarning: '库存预警',
  WarehouseList: '仓库管理',
};

// 各分组展开状态:手风琴式,同一时间最多展开一个一级菜单的二级菜单
const expandedMap = reactive<Record<string, boolean>>({});

// 判断父级菜单是否包含激活的子项（用于父级文字高亮，区别于子项的 active 高亮）
function containsActive(item: MenuItem): boolean {
  return !!item.children?.some((c) => c.path && route.path.startsWith(c.path));
}

/**
 * 独占展开指定分组,并折叠其他所有分组
 * @param label 要展开的一级菜单名
 */
function expandOnly(label: string) {
  visibleMenuItems.value.forEach((item) => {
    if (item.children) {
      expandedMap[item.label] = item.label === label;
    }
  });
}

function toggleExpand(label: string) {
  // 已展开则收起(全部折叠);未展开则独占展开,自动折叠其他一级菜单
  if (expandedMap[label]) {
    expandedMap[label] = false;
    return;
  }
  expandOnly(label);
}

// 侧边栏收起状态:持久化到 localStorage,刷新页面后保持
const SIDEBAR_COLLAPSED_KEY = 'saleshub.sidebar.collapsed';
const isSidebarCollapsed = ref(localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1');

/** 更新收起状态并持久化 */
function setSidebarCollapsed(value: boolean) {
  isSidebarCollapsed.value = value;
  localStorage.setItem(SIDEBAR_COLLAPSED_KEY, value ? '1' : '0');
}

/** 顶栏按钮:收起/展开整个侧边栏 */
function toggleSidebar() {
  setSidebarCollapsed(!isSidebarCollapsed.value);
}

/**
 * 父级菜单点击:
 * 展开状态下切换该分组展开/收起(展开时自动折叠其他分组);
 * 收起状态下子菜单不可见,点击图标先展开整个侧边栏并独占展开对应分组
 */
function handleParentClick(item: MenuItem) {
  if (!isSidebarCollapsed.value) {
    toggleExpand(item.label);
    return;
  }
  setSidebarCollapsed(false);
  expandOnly(item.label);
}

// 路由切换时独占展开包含当前路由的父级(自动折叠其他分组),避免用户找不到当前位置
watch(
  () => route.path,
  () => {
    const activeGroup = visibleMenuItems.value.find((item) => item.children && containsActive(item));
    if (activeGroup) {
      expandOnly(activeGroup.label);
    }
  },
  { immediate: true },
);

const currentTitle = computed(() => {
  const metaTitle = route.meta.title as string | undefined;
  if (metaTitle) return metaTitle;
  return routeTitleMap[route.name as string] || 'SalesHub';
});

const displayName = computed(() => authStore.user?.name || authStore.user?.username || '用户');
const userInitial = computed(() => displayName.value.charAt(0).toUpperCase());
const roleLabel = computed(() => (authStore.user?.role === 'admin' ? '管理员' : '普通用户'));

function handleLogout() {
  // 二次确认避免误触；确认后清理登录态并跳回登录页
  Modal.confirm({
    title: '确认退出登录？',
    okText: '退出',
    cancelText: '取消',
    onOk: () => {
      authStore.logout();
      message.success('已退出登录');
      router.replace('/login');
    },
  });
}
</script>

<style scoped>
/* ============ Tokens（与 Login.vue 共享同一套品牌色与圆角） ============ */
.app-layout {
  /* Brand (sidebar) */
  --brand-bg: #0a0f1e;
  --brand-text: #f4f6fb;
  --brand-text-muted: rgba(244, 246, 251, 0.62);
  --brand-border: rgba(244, 246, 251, 0.08);

  /* Surface (topbar / content) */
  --bg: #fafafa;
  --surface: #ffffff;
  --text: #18181b;
  --text-muted: #52525b;
  --border: #e4e4e7;

  /* Locked accent */
  --accent: #2563eb;
  --accent-hover: #1d4ed8;
  --accent-soft: rgba(37, 99, 235, 0.16);
  --danger: #dc2626;
  --danger-soft: #fef2f2;
  --danger-border: #fecaca;

  /* Shape */
  --radius-sm: 8px;
  --radius-md: 12px;

  /* 固定为视口高度:高度不随内容增长,侧边栏与内容区各自内部滚动,互不影响 */
  height: 100dvh;
  display: grid;
  grid-template-columns: 240px 1fr;
  grid-template-rows: 64px 1fr;
  grid-template-areas:
    'sidebar topbar'
    'sidebar content';
  background: var(--bg);
  color: var(--text);
  font-family:
    -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, 'PingFang SC', 'Hiragino Sans GB',
    'Microsoft YaHei', sans-serif;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

/* ============ Sidebar ============ */
.sidebar {
  grid-area: sidebar;
  position: relative;
  background: var(--brand-bg);
  color: var(--brand-text);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  isolation: isolate;
  /* 声明深色配色:浏览器原生控件(含滚动条)按深色主题渲染 */
  color-scheme: dark;
}

.sidebar-bg {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
}

.sidebar-grid {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(to right, rgba(255, 255, 255, 0.035) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(255, 255, 255, 0.035) 1px, transparent 1px);
  background-size: 48px 48px;
  mask-image: radial-gradient(ellipse 80% 50% at 30% 0%, black 0%, transparent 70%);
  -webkit-mask-image: radial-gradient(ellipse 80% 50% at 30% 0%, black 0%, transparent 70%);
}

.sidebar-glow {
  position: absolute;
  width: 360px;
  height: 360px;
  top: -120px;
  left: -80px;
  background: radial-gradient(circle, #1e40af 0%, transparent 70%);
  filter: blur(80px);
  opacity: 0.4;
}

.sidebar-header {
  position: relative;
  z-index: 1;
  height: 64px;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 24px;
  border-bottom: 1px solid var(--brand-border);
  flex-shrink: 0;
}

.logo-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--accent);
  filter: drop-shadow(0 4px 14px rgba(37, 99, 235, 0.35));
}

.logo-text {
  font-size: 18px;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.sidebar-menu {
  position: relative;
  z-index: 1;
  flex: 1;
  padding: 16px 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  overflow-y: auto;
  /* 深色滚动条(Firefox 标准属性):滑块半透明白,轨道透明 */
  scrollbar-width: thin;
  scrollbar-color: rgba(244, 246, 251, 0.18) transparent;
}

/* Chrome/Edge 自定义滚动条:细滑块融入深色侧边栏 */
.sidebar-menu::-webkit-scrollbar {
  width: 6px;
}

.sidebar-menu::-webkit-scrollbar-track {
  background: transparent;
}

.sidebar-menu::-webkit-scrollbar-thumb {
  background: rgba(244, 246, 251, 0.18);
  border-radius: 3px;
}

.sidebar-menu::-webkit-scrollbar-thumb:hover {
  background: rgba(244, 246, 251, 0.3);
}

.menu-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border-radius: var(--radius-sm);
  color: var(--brand-text-muted);
  font-size: 15px;
  font-weight: 500;
  text-decoration: none;
  transition:
    background 0.18s ease,
    color 0.18s ease;
  position: relative;
  cursor: pointer;
}

.menu-item:hover {
  background: rgba(255, 255, 255, 0.04);
  color: var(--brand-text);
}

.menu-item-active {
  background: var(--accent-soft);
  color: #ffffff;
}

.menu-item-active::before {
  content: '';
  position: absolute;
  left: -12px;
  top: 50%;
  transform: translateY(-50%);
  width: 3px;
  height: 20px;
  background: var(--accent);
  border-radius: 0 3px 3px 0;
}

.menu-icon {
  font-size: 16px;
  flex-shrink: 0;
}

/* 父级菜单（可展开） */
.menu-item-parent {
  width: 100%;
  background: transparent;
  border: none;
  text-align: left;
}

.menu-item-contains-active {
  color: var(--brand-text);
}

.menu-chevron {
  margin-left: auto;
  font-size: 10px;
  color: var(--brand-text-muted);
  transition: transform 0.2s ease;
}

.menu-chevron-open {
  transform: rotate(180deg);
}

/* 二级菜单 */
.menu-submenu {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 4px 0 6px 0;
}

.menu-item-child {
  padding-left: 28px;
  padding-top: 8px;
  padding-bottom: 8px;
}

/* 子级图标比父级略小，维持视觉层级 */
.menu-item-child .menu-icon {
  font-size: 14px;
  opacity: 0.85;
}

.menu-item-child.menu-item-active::before {
  height: 16px;
}

.sidebar-footer {
  position: relative;
  z-index: 1;
  padding: 14px 24px;
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: var(--brand-text-muted);
  border-top: 1px solid var(--brand-border);
  letter-spacing: 0.02em;
  flex-shrink: 0;
}

/* ============ Sidebar 收起模式(整个侧边栏压缩为 72px 图标栏) ============ */
.app-layout.is-collapsed {
  grid-template-columns: 72px 1fr;
}

.app-layout.is-collapsed .sidebar-header {
  padding: 0;
  justify-content: center;
}

/* 收起时隐藏文字类元素,仅保留图标 */
.app-layout.is-collapsed .logo-text,
.app-layout.is-collapsed .menu-label,
.app-layout.is-collapsed .menu-chevron,
.app-layout.is-collapsed .menu-submenu,
.app-layout.is-collapsed .sidebar-footer {
  display: none !important;
}

.app-layout.is-collapsed .sidebar-menu {
  padding: 16px 8px;
  align-items: center;
}

.app-layout.is-collapsed .menu-item {
  justify-content: center;
  padding: 12px;
}

.app-layout.is-collapsed .menu-item-active::before {
  left: -8px;
}

/* ============ Topbar ============ */
.topbar {
  grid-area: topbar;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  padding: 0 32px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  position: sticky;
  top: 0;
  z-index: 10;
}

.topbar-left {
  display: flex;
  align-items: center;
  gap: 12px;
}

/* 侧边栏收起/展开切换按钮 */
.sidebar-toggle {
  width: 36px;
  height: 36px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text-muted);
  font-size: 16px;
  cursor: pointer;
  flex-shrink: 0;
  transition:
    color 0.18s ease,
    border-color 0.18s ease,
    background 0.18s ease;
  font-family: inherit;
}

.sidebar-toggle:hover {
  color: var(--accent);
  border-color: rgba(37, 99, 235, 0.35);
  background: var(--accent-soft);
}

.page-title {
  font-size: 18px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--text);
  margin: 0;
  line-height: 1.2;
}

.topbar-actions {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-left: auto;
}

.version-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border: 1px solid var(--border);
  border-radius: 20px;
  background: var(--bg);
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition:
    color 0.18s ease,
    border-color 0.18s ease,
    background 0.18s ease;
  font-family: inherit;
}

.version-badge:hover {
  color: var(--accent);
  border-color: rgba(37, 99, 235, 0.35);
  background: var(--accent-soft);
}

.version-icon {
  font-size: 13px;
  color: var(--accent);
}

.version-text {
  font-weight: 600;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}

.version-label {
  padding-left: 6px;
  border-left: 1px solid var(--border);
}

.user-area {
  display: flex;
  align-items: center;
  gap: 16px;
}

.user-info {
  display: flex;
  align-items: center;
  gap: 12px;
}

.user-avatar {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: linear-gradient(135deg, var(--accent) 0%, #1e40af 100%);
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 600;
  font-size: 14px;
  flex-shrink: 0;
  box-shadow: 0 4px 12px rgba(37, 99, 235, 0.25);
}

.user-meta {
  display: flex;
  flex-direction: column;
  line-height: 1.2;
}

.user-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
}

.user-role {
  font-size: 11px;
  color: var(--text-muted);
  margin-top: 2px;
}

.logout-btn {
  border-radius: var(--radius-sm) !important;
  border-color: var(--border) !important;
  color: var(--text-muted) !important;
  background: var(--surface) !important;
  font-size: 13px;
  height: 36px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  transition:
    color 0.18s ease,
    border-color 0.18s ease,
    background 0.18s ease !important;
}

.logout-btn:hover {
  color: var(--danger) !important;
  border-color: var(--danger-border) !important;
  background: var(--danger-soft) !important;
}

/* ============ Content ============ */
.content {
  grid-area: content;
  padding: 32px;
  overflow-y: auto;
  /* 允许网格项收缩到行高以内,使内部滚动条生效 */
  min-height: 0;
}

/* 更新日志弹窗皮肤:modal 内容被 Teleport 到 body,scoped 属性落不到弹窗内部节点,
   须用 :global 并借助 wrap-class-name(changelog-modal-wrap)做作用域钩子;
   选择器带一层 .ant-modal 抬高优先级,仅作用于本弹窗,不污染 antd 全局样式 */
:global(.changelog-modal-wrap .ant-modal .ant-modal-content) {
  background: #0c0e14;
  border: 1px solid #252b38;
  border-radius: 12px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.5);
  padding: 0;
  overflow: hidden;
}

:global(.changelog-modal-wrap .ant-modal .ant-modal-header) {
  background: #141820;
  border-bottom: 1px solid #252b38;
  margin-bottom: 0;
  padding: 14px 20px;
}

:global(.changelog-modal-wrap .ant-modal .ant-modal-title) {
  color: #e8eaed;
  font-weight: 600;
}

:global(.changelog-modal-wrap .ant-modal .ant-modal-close) {
  top: 14px;
  color: #8b93a7;
}

:global(.changelog-modal-wrap .ant-modal .ant-modal-close:hover) {
  color: #e8eaed;
  background: rgba(255, 255, 255, 0.06);
}

:global(.changelog-modal-wrap .ant-modal .ant-modal-body) {
  padding: 0;
  overflow: hidden;
  background: #0c0e14;
}

.changelog-iframe {
  display: block;
  width: 100%;
  height: 75vh;
  max-height: 720px;
  border: none;
  background: #0c0e14;
}

/* ============ Responsive ============ */
/* 移动端：隐藏侧边栏，内容区占满全屏 */
.app-layout.is-mobile {
  grid-template-columns: 1fr;
  grid-template-rows: 56px 1fr;
  grid-template-areas:
    'topbar'
    'content';
}

.app-layout.is-mobile .topbar {
  padding: 0 16px;
}

.app-layout.is-mobile .page-title {
  font-size: 16px;
}

/* 移动端侧边栏整体隐藏,收起/展开按钮无意义,一并隐藏 */
.app-layout.is-mobile .sidebar-toggle {
  display: none;
}

.app-layout.is-mobile .version-badge {
  display: none;
}

.app-layout.is-mobile .user-meta {
  display: none;
}

.app-layout.is-mobile .logout-label {
  display: none;
}

.app-layout.is-mobile .content {
  padding: 16px;
}

@media (max-width: 1024px) {
  .app-layout:not(.is-mobile) {
    grid-template-columns: 72px 1fr;
  }

  .sidebar-header {
    padding: 0;
    justify-content: center;
  }

  .logo-text,
  .menu-label,
  .menu-chevron,
  .menu-submenu,
  .sidebar-footer {
    display: none !important;
  }

  .sidebar-menu {
    padding: 16px 8px;
    align-items: center;
  }

  .menu-item {
    justify-content: center;
    padding: 12px;
  }

  .menu-item-active::before {
    left: -8px;
  }
}

@media (max-width: 640px) {
  .user-meta {
    display: none;
  }

  .version-label {
    display: none;
  }

  .logout-label {
    display: none;
  }

  .content {
    padding: 20px;
  }

  .topbar {
    padding: 0 20px;
  }
}

/* ============ Reduced motion ============ */
@media (prefers-reduced-motion: reduce) {
  .menu-item,
  .logout-btn {
    transition: none !important;
  }
}
</style>
