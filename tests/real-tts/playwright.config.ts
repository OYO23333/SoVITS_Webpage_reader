import { defineConfig } from "@playwright/test";
import { E2E_MOCK_PORT } from "../../playwright.config";

/**
 * 真机验收专用配置。
 * 与 tests/e2e 的差别只有 testDir：复用同一个 webServer（mock TTS 只是被闲置）、
 * globalSetup（build + 生成带 127.0.0.1 主机权限的扩展副本）和 fixture。
 * 生产 ZIP 不受影响，主机权限只加在 .output/chrome-mv3-e2e 副本上。
 *
 * 用法：E2E_REAL_TTS=1 pnpm test:real-tts
 * 前置：本机 http://127.0.0.1:9881/v1 上有真实 Fabric 在跑。
 */
export default defineConfig({
  testDir: "./",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  reporter: [["list"]],
  outputDir: "../../test-results-real-tts",
  use: {
    channel: "chromium",
    headless: process.env.E2E_HEADLESS === "1",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  globalSetup: "../e2e/global-setup.ts",
  webServer: {
    // webServer.command 的 cwd 是 config 所在目录，这里显式回到仓库根。
    command: "node ../e2e/mock-tts-server.mjs",
    url: `http://127.0.0.1:${E2E_MOCK_PORT}/v1/audio/voices`,
    reuseExistingServer: false,
    timeout: 20_000,
    env: { MOCK_TTS_PORT: String(E2E_MOCK_PORT) },
  },
});
