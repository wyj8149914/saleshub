<template>
  <div class="under-construction">
    <div class="construction-card">
      <div class="construction-icon">
        <HourglassOutlined />
      </div>
      <h2 class="construction-title">{{ title }}</h2>
      <p class="construction-desc">功能开发中，敬请期待</p>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * 功能开发中占位页
 * 供菜单规划中尚未实现的页面统一复用,标题取自路由 meta.title
 */
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { HourglassOutlined } from '@ant-design/icons-vue';

const route = useRoute();

/** 页面标题:优先取路由 meta.title,兜底显示通用文案 */
const title = computed(() => (route.meta?.title as string) || '该功能');
</script>

<style scoped lang="scss">
.under-construction {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 60vh;
}

.construction-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 64px 96px;
  background: #ffffff;
  border: 1px solid #e4e4e7;
  border-radius: 12px;
}

.construction-icon {
  font-size: 48px;
  color: #2563eb;
  margin-bottom: 8px;
}

.construction-title {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  color: #18181b;
}

.construction-desc {
  margin: 0;
  font-size: 14px;
  color: #52525b;
}
</style>
