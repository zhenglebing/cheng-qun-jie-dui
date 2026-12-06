import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'
import { createAssistantMiddleware } from './server/ai-proxy.mjs'

// base 使用相对路径，dist 可直接放到 GitHub Pages / Vercel / 任意静态托管的子目录
export default defineConfig(({ mode }) => {
  // 第三参数传 '' 表示不限 VITE_ 前缀：密钥只在 Node 侧可见，不会被打进前端产物
  const env = loadEnv(mode, process.cwd(), '')
  const apiKey = (env.DEEPSEEK_API_KEY || '').trim()
  const model = env.DEEPSEEK_MODEL || 'deepseek-flash'
  const baseUrl = env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com'

  // 开发期的模型代理：前端打同源 /ai/answer，密钥留在 Node 侧，产物里没有密钥
  const assistantPlugin = apiKey
    ? [
        {
          name: 'review-ai-assistant',
          configureServer(server) {
            server.middlewares.use(
              '/ai/answer',
              createAssistantMiddleware({ apiKey, model, baseUrl }),
            )
          },
        },
      ]
    : []

  return {
    base: './',
    plugins: [vue(), ...assistantPlugin],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    build: {
      outDir: 'dist',
      assetsDir: 'assets',
      chunkSizeWarningLimit: 900,
    },
    server: { port: 5173, open: false },
  }
})
