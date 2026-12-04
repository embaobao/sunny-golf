import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

/**
 * 客户端构建：产物是单个 dist/index.html（JS 与 CSS 全部内联，零外部请求）。
 *   · vite          开发服务器（热更新）
 *   · vite build    生产构建
 *   · vite preview  预览构建产物
 */
export default defineConfig({
  plugins: [tailwindcss(), viteSingleFile()],
  build: {
    target: "es2022",
    outDir: "dist",
    emptyOutDir: true,
    cssCodeSplit: false,
    assetsInlineLimit: 100_000_000,
    chunkSizeWarningLimit: 4096,
    modulePreload: { polyfill: false },
  },
  server: { host: "127.0.0.1", port: 5173 },
  preview: { host: "127.0.0.1", port: 4173 },
});
