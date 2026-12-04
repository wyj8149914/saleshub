import { fileURLToPath, URL } from 'node:url';
import { visualizer } from 'rollup-plugin-visualizer';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import vueDevTools from 'vite-plugin-vue-devtools';
import Components from 'unplugin-vue-components/vite';
import { AntDesignVueResolver } from 'unplugin-vue-components/resolvers';

// https://vite.dev/config/
export default defineConfig({
  base: '/sales',
  plugins: [
    vue(),
    // ant-design-vue 按需引入:模板中的 a-xxx 标签自动解析为具名导入,替代 main.ts 的全量 app.use(Antd)
    // antdv 4.x 使用 CSS-in-JS,组件样式随组件运行时注入,无需引样式文件,故 importStyle 关闭;
    // message/Modal 等编程式调用保持原有显式 import,不受本插件影响
    Components({
      dirs: [], // 不扫描本地组件目录,业务组件仍按原有显式 import 使用
      // 生成组件类型声明:模板启用 antd 真实类型校验与 IDE 补全
      // 注意:开启后 vue-tsc 会对模板严格校验,现存 167 处既有绑定报错,需逐步修复
      dts: 'src/components.d.ts',
      resolvers: [
        AntDesignVueResolver({
          importStyle: false,
        }),
      ],
    }),
    vueDevTools(),
    visualizer({
      open: true, // 构建完成后自动打开报告
      filename: 'dist/stats.html',
      gzipSize: true, // 显示 gzip 后体积
      brotliSize: true, // 显示 brotli 后体积
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  // Vite 8 使用 Oxc 压缩：打包时丢弃 console / debugger（仅 production build）
  build: {
    rolldownOptions: {
      output: {
        minify: {
          compress: {
            dropConsole: true,
            dropDebugger: true,
          },
        },
      },
    },
  },
});
