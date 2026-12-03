import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// https://vite.dev/config/
export default defineConfig(async ({ mode }) => {
  const plugins = [react()];
  // npm run dev:mock → 백엔드 없이 가짜 API(mock/mock-api.js)로 로그인·회원 기능 시험
  if (mode === "mock") plugins.push((await import("./mock/mock-api.js")).default());
  return {
    plugins,
    server: {
      // 백엔드(Spring, 기본 8080)로 API 요청을 넘김 (mock 모드에서는 가짜 API가 먼저 받음)
      proxy: {
        "/api": { target: "http://localhost:8080", changeOrigin: true },
      },
    },
  };
});
