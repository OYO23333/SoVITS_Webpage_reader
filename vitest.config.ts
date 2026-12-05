import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": resolve(import.meta.dirname, "src") },
  },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.{ts,tsx}"],
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov", "json-summary"],
      reportsDirectory: "coverage",
      // 只统计纯逻辑层：React 组件与 Chrome API 入口由 E2E 覆盖。
      include: ["src/core/**/*.ts", "src/providers/**/*.ts", "src/storage/**/*.ts"],
      exclude: ["src/**/*.d.ts", "src/**/index.ts"],
      // 先记录基线；门槛在稳定后逐步提高，避免一开始就把未覆盖文件当作失败理由。
      thresholds: {
        lines: 60,
        functions: 60,
        branches: 55,
        statements: 60,
      },
    },
  },
});
