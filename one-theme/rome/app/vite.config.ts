import path from 'node:path'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
// 打成一个能直接插进 sub2api 页面的脚本：../theme/public/rome.js 和 rome.css
export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: { 'process.env.NODE_ENV': '"production"' },
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  build: {
    outDir: '../theme/public', emptyOutDir: false, copyPublicDir: false, chunkSizeWarningLimit: 2000,
    lib: { entry: 'src/main.tsx', name: 'OneThemeRome', formats: ['iife'], fileName: () => 'rome.js', cssFileName: 'rome' },
  },
})
