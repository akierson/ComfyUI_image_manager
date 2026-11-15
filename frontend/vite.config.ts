import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

// Built output lives in ../dist (not under web/, which ComfyUI scans for extensions).
export default defineConfig({
  plugins: [vue()],
  base: '/image-manager/app/',
  build: { outDir: '../dist', emptyOutDir: true },
  test: { environment: 'jsdom', include: ['tests/**/*.test.ts'] },
})
