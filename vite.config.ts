import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tsconfigPaths from "vite-tsconfig-paths";
import { traeBadgePlugin } from 'vite-plugin-trae-solo-badge';

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react({
      babel: {
        plugins: [
          'react-dev-locator',
        ],
      },
    }),
    traeBadgePlugin({
      variant: 'dark',
      position: 'bottom-right',
      prodOnly: true,
      clickable: true,
      clickUrl: 'https://www.trae.ai/solo?showJoin=1',
      autoTheme: true,
      autoThemeTarget: '#root'
    }),
    tsconfigPaths(),
  ],
  // react-draggable (react-grid-layout 依赖) 在预打包产物中引用了 process.env.DRAGGABLE_DEBUG，
  // Vite 浏览器环境默认未定义 process，会导致拖拽功能抛出 ReferenceError。
  // 通过 optimizeDeps.esbuildOptions.define 在 esbuild 预打包阶段做静态字符串替换，
  // 让条件判断走 falsy 分支，避免运行时引用 process。
  optimizeDeps: {
    esbuildOptions: {
      define: {
        'process.env.DRAGGABLE_DEBUG': 'undefined',
        'process.env.NODE_ENV': JSON.stringify('development'),
      },
    },
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
        secure: false,
        configure: (proxy) => {
          proxy.on('error', (err) => {
            console.log('proxy error', err);
          });
          proxy.on('proxyReq', (proxyReq, req) => {
            console.log('Sending Request to the Target:', req.method, req.url);
          });
          proxy.on('proxyRes', (proxyRes, req) => {
            console.log('Received Response from the Target:', proxyRes.statusCode, req.url);
          });
        },
      }
    }
  }
})
