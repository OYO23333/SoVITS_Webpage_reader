/**
 * Playwright globalSetup：构建并生成 E2E 扩展副本。
 * 放在这里而不是 webServer 里，是因为扩展加载路径必须在测试进程启动前就确定。
 */
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");

export default function globalSetup(): void {
  const port = process.env.E2E_MOCK_PORT ?? "19881";
  // E2E_SOURCE_ZIP 存在时跳过构建：被测对象就是已打好的发布 ZIP，
  // 重新 build 只会掩盖「ZIP 与源码不一致」这类问题。
  if (!process.env.E2E_SOURCE_ZIP) {
    // 统一 shell:false，避免 Windows 命令解释器吃掉参数。
    execFileSync("pnpm", ["build"], { cwd: root, stdio: "inherit", shell: true });
  }
  execFileSync(
    process.execPath,
    [resolve(root, "tests/e2e/prepare-extension.mjs"), "--port", port],
    { cwd: root, stdio: "inherit" },
  );
}
