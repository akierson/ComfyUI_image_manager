import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// Builds the E2E harness page into dist/harness without clearing the app build.
export default defineConfig({
  plugins: [vue()],
  base: '/dist/harness/',
  build: { outDir: '../dist/harness', emptyOutDir: false, rollupOptions: { input: 'harness.html' } },
})
