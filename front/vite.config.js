import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // 백엔드(Spring, 기본 8080)로 API 요청을 넘김. 예: 텃밭 불러오기 /api/garden
    proxy: {
      "/api": { target: "http://localhost:8080", changeOrigin: true },
    },
  },
});
