import { defineConfig } from "@playwright/test";

/**
 * 扩展 E2E 只跑生产构建产物（.output/chrome-mv3）。
 * 跑测试前 `pnpm test:e2e` 会先构建，再由 prepare-extension.mjs 复制成隔离副本，
 * 给副本 manifest 补一条 mock TTS 的 host_permissions。
 *
 * 为什么用 channel: "chromium"：
 * Chrome/Edge 新版本已不支持命令行侧载扩展所需的启动参数，
 * 用 Playwright 自带 Chromium 才能在 CI 与本机都稳定加载 MV3 扩展。
 * 目标 Chrome 的真实行为仍按 docs/development.md 的人工验收清单确认。
 *
 * mock TTS 固定 19881，避开真实 Fabric 的 9881；
 * 若 19881 被占用，webServer 直接失败而不是悄悄换端口。
 */
export const E2E_MOCK_PORT = Number(process.env.E2E_MOCK_PORT ?? 19881);

export default defineConfig({
  testDir: "./tests/e2e",
  // 在测试进程启动前完成 build + 生成带 mock TTS 权限的扩展副本。
  globalSetup: "./tests/e2e/global-setup.ts",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  // 重试只用于吸收 MV3 Service Worker 冷启动抖动；真实断言失败仍要看 trace。
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  outputDir: "test-results",
  use: {
    channel: "chromium",
    headless: process.env.E2E_HEADLESS === "1",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "off",
  },
  webServer: {
    command: `node tests/e2e/mock-tts-server.mjs`,
    url: `http://127.0.0.1:${E2E_MOCK_PORT}/v1/audio/voices`,
    reuseExistingServer: false,
    timeout: 20_000,
    env: { MOCK_TTS_PORT: String(E2E_MOCK_PORT) },
  },
});
