import { createApp } from 'vue';
import { createPinia } from 'pinia';
import 'ant-design-vue/dist/reset.css';
import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';

import App from './App.vue';
import router from './router';

dayjs.locale('zh-cn');

const app = createApp(App);

app.use(createPinia());
app.use(router);
// ant-design-vue 不再全量注册:模板中的 a-xxx 组件由 vite.config.ts 的
// unplugin-vue-components + AntDesignVueResolver 按需自动导入,减小入口体积

app.mount('#app');
