import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 全部資源使用相對路徑，方便直接用檔案總管開啟
// dist/index.html、搬移資料夾，以及部署至 GitHub Pages。
export default defineConfig({
  base: './',

  plugins: [react()],

  server: {
    port: 5180,
    strictPort: false,
    open: true,
  },

  preview: {
    port: 5180,
    open: true,
  },
});