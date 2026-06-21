import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// 直接引用 @im/core 的源码，免去先构建 core 的步骤（dev/build 一致）。
const coreSrc = fileURLToPath(new URL('../../packages/im-core/src/index.ts', import.meta.url));

// dev proxy：把浏览器 HTTP 请求转发到服务端，规避 im-connect 未配置 CORS 的问题。
// WebSocket 不走代理，由前端直连 ws://localhost:8091/ws。
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@im/core': coreSrc,
    },
  },
  server: {
    port: 5173,
    proxy: {
      // 登录等 → im-user(8081)
      '/api/user': {
        target: 'http://localhost:8081',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/user/, ''),
      },
      // 在线会话等 → im-connect(8083)
      '/api/connect': {
        target: 'http://localhost:8083',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/connect/, ''),
      },
      // 历史消息等 → im-message(8082)
      '/api/message': {
        target: 'http://localhost:8082',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/message/, ''),
      },
    },
  },
});
