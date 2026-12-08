/**
 * 发布 ZIP 的干净加载验收（门禁 G5）。
 *
 * 加载的是 `release:package` 产出的 ZIP 解压目录，不是 `.output/chrome-mv3`
 * 构建目录，也不追加任何主机权限——即用户拿到的那份文件。
 *
 * 这里能自动验证什么：
 *   1. ZIP 能解开，manifest 是生产版（无 host_permissions、min Chrome 150）
 *   2. 干净 profile 里能加载、SW 能起、工作台能渲染
 *   3. 许可文件随包分发
 *   4. 未授予主机权限时，产品给出明确错误而不是静默失败
 *   5. 点「读取角色」确实发起了 chrome.permissions.request
 *
 * 不能自动验证什么：Chrome 的原生授权气泡是浏览器窗口外的 UI，
 * Playwright 点不到；profile 里的 Secure Preferences 有 MAC 校验，
 * 手写 granted_permissions 会被丢弃（已实测）。因此「允许授权后合成」
 * 这一步由 tests/real-tts/real-fabric.spec.ts 在同一份代码上覆盖，
 * 差异只有 manifest 里注入的 host_permissions 一行。
 *
 * 用法：E2E_REAL_TTS=1 pnpm test:release-zip
 * 前置：pnpm release:package，且本机 9881 有真实 Fabric。
 */
import { test, expect, chromium, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, readdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { seedProviderConfig, sendExtensionMessage } from "../e2e/fixtures";
import type { ProviderConfig, VoiceInfo } from "../../src/types/provider";

const REAL_BASE_URL = process.env.E2E_REAL_TTS_URL ?? "http://127.0.0.1:9881/v1";
// 本地跑 release:package 的产物；CI 直接指向下载回来的 artifact，避开构建清理。
const ZIP_PATH = resolve(
  process.env.E2E_RELEASE_ZIP ?? ".output/gpt-sovits-reader-0.1.0-chrome.zip",
);

// 本用例不需要真实 Fabric：未授权时的失败路径本身就是断言对象。
// 只要有发布 ZIP 就能跑，因此 CI 的 package job 之后可以接着跑这一条。
test.skip(!existsSync(ZIP_PATH), "缺少发布 ZIP，请先 pnpm release:package");
test.setTimeout(180_000);

test("干净 profile 加载发布 ZIP：manifest、许可文件、UI 与权限门控", async () => {
  expect(existsSync(ZIP_PATH), "缺少发布 ZIP，请先 pnpm release:package").toBe(true);

  const workDir = await mkdtemp(join(tmpdir(), "gpt-sovits-release-zip-"));
  const extensionDir = join(workDir, "unzipped");
  let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  try {
    extractZip(ZIP_PATH, extensionDir);
    const entries = await readdir(extensionDir);
    console.log(`[release-zip] 解压 ${entries.length} 个顶层条目: ${entries.join(", ")}`);
    expect(entries).toContain("manifest.json");
    expect(entries).toContain("LICENSE.txt");
    expect(entries).toContain("THIRD_PARTY_NOTICES.md");

    const manifest = JSON.parse(await readFile(join(extensionDir, "manifest.json"), "utf8")) as {
      host_permissions?: string[];
      optional_host_permissions?: string[];
      minimum_chrome_version?: string;
      permissions?: string[];
    };
    console.log(`[release-zip] manifest: ${JSON.stringify(manifest)}`);
    // 发布包必须没有常驻主机权限；这条守不住，CWS 的权限说明口径就变了。
    expect(manifest.host_permissions ?? []).toEqual([]);
    expect(manifest.minimum_chrome_version).toBe("150");
    expect(manifest.optional_host_permissions ?? []).toContain("http://*/*");
    expect(manifest.permissions ?? []).not.toContain("tabs");

    context = await chromium.launchPersistentContext(join(workDir, "profile"), {
      channel: "chromium",
      headless: false,
      args: [
        `--disable-extensions-except=${extensionDir}`,
        `--load-extension=${extensionDir}`,
        "--autoplay-policy=no-user-gesture-required",
        "--mute-audio",
      ],
    });

    const worker = await waitForWorker(context);
    const extensionId = new URL(worker.url()).hostname;
    console.log(`[release-zip] 从 ZIP 加载成功，extensionId=${extensionId}`);

    const page = await context.newPage();
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(String(err)));
    await page.goto(`chrome-extension://${extensionId}/workbench.html`);
    await expect(page.getByRole("heading").first()).toBeVisible();
    console.log("[release-zip] 工作台渲染正常");

    // 发布包默认没有该 origin 的权限，产品必须说清楚，而不是静默失败。
    await seedProviderConfig(page, REAL_BASE_URL);
    const provider = (await sendExtensionMessage<{ provider: ProviderConfig }>(page, "config/get"))
      .provider;
    const denied = await sendExtensionMessage<VoiceInfo[]>(page, "config/voices", { provider })
      .then(() => ({ ok: true as const, message: "" }))
      .catch((error: unknown) => ({ ok: false as const, message: String(error) }));
    console.log(`[release-zip] 未授权读取角色: ok=${denied.ok} ${denied.message}`);
    expect(denied.ok, "未授予主机权限却成功访问了真实 Fabric").toBe(false);
    expect(denied.message.length).toBeGreaterThan(0);

    // 点真实按钮：产品在 onClick 里调用 chrome.permissions.request。
    // 原生气泡会挂住 Promise，这里只断言请求确实发起，不等它被点。
    await openSettingsAndClickLoadVoices(page);
    console.log("[release-zip] 「读取角色」已触发 chrome.permissions.request");

    console.log(`[release-zip] 控制台错误 ${consoleErrors.length} 条`);
    expect(consoleErrors).toEqual([]);
    console.log("[release-zip] PASS");
  } finally {
    await context?.close();
    await rm(workDir, { recursive: true, force: true, maxRetries: 3 }).catch(() => undefined);
  }
});

/** 工作台 → 声音设置 → 读取角色，走产品自己的按钮，不直接调 API。 */
async function openSettingsAndClickLoadVoices(page: Page): Promise<void> {
  await page.getByRole("button", { name: "声音设置" }).click();
  const loadButton = page.getByRole("button", { name: /读取角色|读取中/ }).first();
  await expect(loadButton).toBeVisible();
  // request() 在原生气泡上挂起，点击本身已证明调用链到达，不等它 resolve。
  // headless 下浏览器会立刻拒绝，此时按钮回到「读取角色」并给出未授予提示；
  // 有界面时停在中「读取中」。两种都算调用链走通。
  await loadButton.click({ noWaitAfter: true, timeout: 5_000 });

  const deadline = Date.now() + 10_000;
  let snapshot = "";
  while (Date.now() < deadline) {
    const label = (await loadButton.textContent()) ?? "";
    const hints = (await page.locator(".reader-options__hint").allTextContents()).join(" ");
    snapshot = `${label.trim()} | ${hints.trim()}`;
    if (/读取中|未授予|权限/.test(snapshot)) break;
    await page.waitForTimeout(200);
  }
  console.log(`[release-zip] 「读取角色」调用链走通: ${snapshot.slice(0, 140)}`);
  expect(snapshot, "点击「读取角色」后没有任何权限相关反馈").toMatch(/读取中|未授予|权限/);
}

function extractZip(zip: string, dest: string): void {
  if (process.platform === "win32") {
    // 这台机器的 PowerShell 7 上 Expand-Archive 会抛 MethodCountCouldNotFindBest，
    // 直接调 .NET 的 ZipFile.ExtractToDirectory 可稳定解开 WXT 产出的 ZIP。
    execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-Command",
        "Add-Type -AssemblyName System.IO.Compression.FileSystem; " +
          `[System.IO.Compression.ZipFile]::ExtractToDirectory('${zip}','${dest}')`,
      ],
      { stdio: "inherit" },
    );
    return;
  }
  execFileSync("unzip", ["-q", zip, "-d", dest], { stdio: "inherit" });
}

async function waitForWorker(
  context: Awaited<ReturnType<typeof chromium.launchPersistentContext>>,
) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const worker = context.serviceWorkers().find((w) => w.url().startsWith("chrome-extension://"));
    if (worker) return worker;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("发布 ZIP 的 Service Worker 未启动");
}
