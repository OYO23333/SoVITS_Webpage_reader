#!/usr/bin/env node
/**
 * 生成 Chrome Web Store 商店截图（严格 1280x800）。
 *
 * 原则：全部画面来自真实构建产物 + 真实扩展 UI，不做占位图、不 P 图、不画 mockup。
 * - 构建：跑 `pnpm build`，再用 tests/e2e/prepare-extension.mjs 生成 .output/chrome-mv3-e2e
 *   （该脚本会给 manifest 补 host_permissions，等价于用户已授予本机 TTS 地址访问权限）。
 * - TTS：播放类截图用 tests/e2e 的 mock TTS（19881），因为真实 Fabric 每句约 23 秒，
 *   等不出「合成中 / 播放中」的中间态；设置页截图优先用本机真实 Fabric（9881）。
 * - 浮层是 closed shadow DOM，只能按坐标点击右下角图标。
 *
 * 用法：node scripts/capture-screenshots.mjs [--skip-build]
 */

import { chromium } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = resolve(ROOT, "docs/store/screenshots");
const EXTENSION_DIR = resolve(ROOT, ".output/chrome-mv3-e2e");
const MOCK_PORT = Number(process.env.E2E_MOCK_PORT ?? 19881);
const MOCK_ORIGIN = `http://127.0.0.1:${MOCK_PORT}`;
const MOCK_BASE = `${MOCK_ORIGIN}/v1`;
const FABRIC_BASE = process.env.CAPTURE_FABRIC_BASE ?? "http://127.0.0.1:9881/v1";
const FABRIC_ORIGIN = new URL(FABRIC_BASE).origin;
const ARTICLE_URL = `${MOCK_ORIGIN}/store-article`;
const VIEWPORT = { width: 1280, height: 800 };

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function log(message) {
  console.log(`[capture] ${message}`);
}

/* ------------------------------------------------------------------ 构建产物 */

function run(cmd, args, { shell = false } = {}) {
  execFileSync(cmd, args, { cwd: ROOT, stdio: "inherit", shell });
}

/** Windows 上 pnpm 是 .cmd，必须走 shell；node 路径含空格，不能走 shell。 */
function runPnpm(args) {
  run("pnpm", args, { shell: true });
}

async function reachable(url, timeoutMs = 3000) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    return response.ok;
  } catch {
    return false;
  }
}

async function prepareExtension({ skipBuild }) {
  if (!skipBuild) {
    log("pnpm build");
    runPnpm(["build"]);
  }
  const manifestPath = resolve(ROOT, ".output/chrome-mv3/manifest.json");
  if (!existsSync(manifestPath)) throw new Error("缺少 .output/chrome-mv3，请先 pnpm build");

  log(`prepare-extension --port ${MOCK_PORT}`);
  run(process.execPath, [
    resolve(ROOT, "tests/e2e/prepare-extension.mjs"),
    "--port",
    String(MOCK_PORT),
  ]);

  // 设置页要展示「本机真实 Fabric + 真实角色」，需要该源已授权。
  // prepare-extension 只补了 mock 端口；这里等价地补上真实 Fabric 源（可选 host permission 的正常授予态）。
  const e2eManifestPath = resolve(EXTENSION_DIR, "manifest.json");
  const manifest = JSON.parse(readFileSync(e2eManifestPath, "utf8"));
  const origins = new Set(manifest.host_permissions ?? []);
  origins.add(`${FABRIC_ORIGIN}/*`);
  manifest.host_permissions = [...origins];
  writeFileSync(e2eManifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  log(`manifest.host_permissions = ${manifest.host_permissions.join(", ")}`);
}

/* --------------------------------------------------------------- mock TTS */

async function ensureMockTts() {
  if (await reachable(`${MOCK_BASE}/audio/voices`)) {
    log(`复用已在运行的 mock TTS: ${MOCK_BASE}`);
    await fetch(`${MOCK_ORIGIN}/__reset`, { method: "POST" }).catch(() => undefined);
    return null;
  }
  log(`启动 mock TTS: ${MOCK_BASE}`);
  const child = spawn(process.execPath, [resolve(ROOT, "tests/e2e/mock-tts-server.mjs")], {
    cwd: ROOT,
    env: { ...process.env, MOCK_TTS_PORT: String(MOCK_PORT) },
    stdio: "inherit",
  });
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (await reachable(`${MOCK_BASE}/audio/voices`, 1000)) return child;
    await sleep(200);
  }
  child.kill();
  throw new Error("mock TTS 没有起来");
}

/* ---------------------------------------------------------------- 演示长文 */

/** 极简 markdown → html，只为把项目文档渲染成一篇真实长文页面（不涉及扩展 UI）。 */
function markdownToHtml(markdown) {
  const inline = (text) =>
    text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");

  const out = [];
  let listTag = null;
  const closeList = () => {
    if (listTag) {
      out.push(`</${listTag}>`);
      listTag = null;
    }
  };
  let inFence = false;

  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim();
    if (/^```/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    if (!line) {
      closeList();
      continue;
    }
    if (line.startsWith("|")) continue; // 表格不进演示正文页
    if (line.startsWith(">")) {
      closeList();
      out.push(`<blockquote>${inline(line.replace(/^>\s?/, ""))}</blockquote>`);
      continue;
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      closeList();
      const level = heading[1].length;
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      continue;
    }
    const bullet = /^[-*]\s+(.*)$/.exec(line);
    const numbered = /^\d+\.\s+(.*)$/.exec(line);
    if (bullet || numbered) {
      const tag = bullet ? "ul" : "ol";
      if (listTag !== tag) {
        closeList();
        out.push(`<${tag}>`);
        listTag = tag;
      }
      out.push(`<li>${inline((bullet ?? numbered)[1])}</li>`);
      continue;
    }
    closeList();
    out.push(`<p>${inline(line)}</p>`);
  }
  closeList();
  return out.join("\n");
}

function buildArticlePage() {
  const markdown = readFileSync(resolve(ROOT, "docs/overview.md"), "utf8");
  const body = markdownToHtml(markdown);
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>GPT-SoVITS 阅读器 · 项目总结与宣传</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: #fbfbfa;
    color: #24292f;
    font: 16px/1.9 "Segoe UI", "Microsoft YaHei", system-ui, sans-serif;
  }
  .site-header {
    border-bottom: 1px solid #e7e7e4;
    background: #fff;
  }
  .site-header div {
    max-width: 760px;
    margin: 0 auto;
    padding: 14px 24px;
    font-size: 13px;
    letter-spacing: .08em;
    color: #6b7280;
  }
  article {
    max-width: 760px;
    margin: 0 auto;
    padding: 28px 24px 96px;
  }
  h1 { font-size: 30px; line-height: 1.4; margin: 8px 0 18px; }
  h2 { font-size: 21px; margin: 32px 0 10px; }
  h3 { font-size: 17px; margin: 24px 0 8px; }
  p, li { color: #333b42; }
  blockquote {
    margin: 16px 0;
    padding: 8px 16px;
    border-left: 3px solid #d7dcd4;
    color: #55605a;
  }
  code { background: #f1f2ee; padding: 1px 5px; border-radius: 4px; font-size: 14px; }
  ul, ol { padding-left: 24px; }
</style>
</head>
<body>
  <div class="site-header"><div>GPT-SoVITS 阅读器 · 文档</div></div>
  <article>${body}</article>
</body>
</html>`;
}

/* --------------------------------------------------------------- 扩展通信 */

async function sendMessage(page, type, payload) {
  const result = await page.evaluate(
    async ({ messageType, messagePayload }) =>
      chrome.runtime.sendMessage({
        protocolVersion: 1,
        type: messageType,
        requestId: crypto.randomUUID(),
        payload: messagePayload,
      }),
    { messageType: type, messagePayload: payload },
  );
  if (!result?.ok) throw new Error(`${type} 失败: ${result?.error ?? "无响应"}`);
  return result.data;
}

async function seedConfig(page, { baseUrl, voiceId, voiceName, presetName }) {
  await sendMessage(page, "config/save", {
    provider: {
      id: "store-capture-provider",
      type: "gpt-sovits",
      name: "本机 GPT-SoVITS Fabric",
      baseUrl,
      apiProfile: "gpt-sovits-fabric-v1",
      timeoutMs: 180_000,
    },
    preset: {
      id: "store-capture-preset",
      providerId: "store-capture-provider",
      name: presetName,
      textLanguage: "zh",
      promptText: "",
      promptLanguage: "zh",
      referenceMode: "server-path",
      promptAudioPath: "",
      voiceId,
      voiceName,
      inferenceParams: { speedFactor: 1 },
      revision: 1,
    },
  });
}

async function waitForProgress(page, predicate, timeoutMs = 40_000) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) {
    last = await sendMessage(page, "playback/get", undefined);
    if (predicate(last)) return last;
    await sleep(200);
  }
  throw new Error(`等待播放状态超时，最后一次: ${JSON.stringify(last)}`);
}

/* ------------------------------------------------------------------ 截图 */

function pngSize(file) {
  const buffer = readFileSync(file);
  if (buffer.length < 24 || buffer.readUInt32BE(0) !== 0x89504e47)
    throw new Error(`${file} 不是 PNG`);
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20), bytes: buffer.length };
}

async function shoot(page, name) {
  const file = resolve(OUT_DIR, name);
  await page.screenshot({ path: file, type: "png" });
  const size = pngSize(file);
  log(`${name} → ${size.width}x${size.height}, ${(size.bytes / 1024).toFixed(0)} KB`);
  return { name, ...size };
}

async function main() {
  const skipBuild = process.argv.includes("--skip-build");
  // 只清 PNG，保留同目录的 README.md（说明文档随截图一起入库）。
  mkdirSync(OUT_DIR, { recursive: true });
  for (const entry of readdirSync(OUT_DIR)) {
    if (entry.endsWith(".png")) rmSync(resolve(OUT_DIR, entry), { force: true });
  }

  await prepareExtension({ skipBuild });
  const mock = await ensureMockTts();
  const fabricUp = await reachable(`${FABRIC_BASE}/audio/voices`);
  log(
    `本机 Fabric ${FABRIC_BASE} ${fabricUp ? "在线，设置页使用真实角色" : "不可达，设置页回退 mock"}`,
  );

  const userDataDir = resolve(tmpdir(), `gpt-sovits-reader-capture-${process.pid}`);
  rmSync(userDataDir, { recursive: true, force: true });

  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: "chromium",
    headless: true,
    viewport: VIEWPORT,
    deviceScaleFactor: 1,
    colorScheme: "light",
    locale: "zh-CN",
    args: [
      `--disable-extensions-except=${EXTENSION_DIR}`,
      `--load-extension=${EXTENSION_DIR}`,
      "--autoplay-policy=no-user-gesture-required",
      "--mute-audio",
    ],
  });

  const shots = [];
  try {
    // 等扩展 Service Worker，拿扩展 ID。
    let extensionId;
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      const worker = context
        .serviceWorkers()
        .find((item) => item.url().startsWith("chrome-extension://"));
      if (worker) {
        extensionId = new URL(worker.url()).hostname;
        break;
      }
      await sleep(250);
    }
    if (!extensionId) throw new Error("没有等到扩展 Service Worker");
    log(`扩展 ID = ${extensionId}`);

    const workbench = await context.newPage();
    await workbench.goto(`chrome-extension://${extensionId}/workbench.html`);
    await workbench.waitForLoadState("domcontentloaded");
    await seedConfig(workbench, {
      baseUrl: MOCK_BASE,
      voiceId: "e2e-voice",
      voiceName: "E2E Voice",
      presetName: "默认声音",
    });

    // ---- 演示页面 + 内容脚本注入
    const articlePage = await context.newPage();
    const pageHtml = buildArticlePage();
    await articlePage.route(ARTICLE_URL, (route) =>
      route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: pageHtml }),
    );
    await articlePage.goto(ARTICLE_URL);
    await articlePage.waitForLoadState("domcontentloaded");

    const tabId = await workbench.evaluate(
      async ({ tabUrl }) => {
        const [tab] = await chrome.tabs.query({ url: tabUrl });
        if (!tab?.id) throw new Error("找不到演示标签页");
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["reader.js"] });
        return tab.id;
      },
      { tabUrl: ARTICLE_URL },
    );
    await articlePage.locator("#gpt-sovits-reader-overlay").waitFor({ timeout: 15_000 });
    log(`内容脚本已注入，tabId = ${tabId}`);

    const extracted = await workbench.evaluate(async (id) => {
      const response = await chrome.tabs.sendMessage(id, { type: "reader:extract" });
      return response;
    }, tabId);
    if (!extracted?.ok) throw new Error(`正文提取失败: ${extracted?.error ?? "无响应"}`);
    log(`提取正文「${extracted.data.title}」${extracted.data.text.length} 字`);

    const article = await sendMessage(workbench, "article/create", {
      title: extracted.data.title,
      text: extracted.data.text,
      sourceType: "page",
      sourceUrl: ARTICLE_URL,
    });
    log(`文章已保存：${article.articleId}，${article.segmentCount} 句`);

    // ---- 01 浮层 + 句级高亮
    await sendMessage(workbench, "playback/start", {
      articleId: article.articleId,
      startOrdinal: 0,
      tabId,
    });
    await workbench.evaluate(async (id) => {
      await chrome.tabs.sendMessage(id, { type: "reader:show-overlay" });
    }, tabId);

    await articlePage.waitForFunction(
      () => {
        const set = CSS.highlights?.get("reader-current");
        return Boolean(set && set.size > 0);
      },
      undefined,
      { timeout: 40_000 },
    );
    const playing = await waitForProgress(
      workbench,
      (state) => state.status === "playing" && state.currentOrdinal >= 2,
    );
    log(
      `01 状态：第 ${playing.currentOrdinal + 1}/${playing.totalSegments} 句，合成就绪 ${playing.synthesisReadyCount}`,
    );

    // 浮层默认收起，点右下角圆形图标（closed shadow DOM，只能按坐标点）。
    const viewport = articlePage.viewportSize();
    await articlePage.mouse.click(viewport.width - 24 - 29, viewport.height - 92 - 29);
    await sleep(400);
    shots.push(await shoot(articlePage, "01-floating-reading.png"));

    // ---- 02 工作台：双进度条 + 分句列表
    // 工作台页要在建文章之后重新进入，否则 article/last 为空、分句列表是空态。
    const target = Math.min(12, playing.totalSegments - 1);
    await workbench.goto(
      `chrome-extension://${extensionId}/workbench.html?articleId=${article.articleId}&tabId=${tabId}`,
    );
    await workbench.waitForLoadState("domcontentloaded");
    await workbench.getByTestId("article-title").waitFor({ timeout: 20_000 });
    await workbench.locator('[data-testid="segment-item"]').first().waitFor({ timeout: 20_000 });

    await sendMessage(workbench, "playback/start", {
      articleId: article.articleId,
      startOrdinal: target,
      tabId,
    });
    const workbenchState = await waitForProgress(
      workbench,
      (state) => state.status === "playing" && state.currentOrdinal >= target,
    );
    await workbench.getByTestId("playback-status").waitFor();
    await workbench.locator(".reader-segments li.active").first().scrollIntoViewIfNeeded();
    await sleep(600);
    log(
      `02 状态：第 ${workbenchState.currentOrdinal + 1}/${workbenchState.totalSegments} 句，` +
        `合成就绪 ${workbenchState.synthesisReadyCount}`,
    );
    shots.push(await shoot(workbench, "02-workbench.png"));

    // ---- 04 朗读历史（真实播放过才有数据）
    const historyPage = await context.newPage();
    await historyPage.goto(`chrome-extension://${extensionId}/workbench.html?tab=history`);
    await historyPage.waitForLoadState("domcontentloaded");
    await historyPage.getByRole("heading", { name: "最近句子" }).waitFor({ timeout: 15_000 });
    await historyPage.getByText("缓存可用").first().waitFor({ timeout: 15_000 });
    shots.push(await shoot(historyPage, "04-history.png"));

    // 冻结播放状态，再切到设置页。
    await sendMessage(workbench, "playback/control", { action: "pause" });

    // ---- 03 服务设置（真实 Fabric + 真实角色）
    await seedConfig(workbench, {
      baseUrl: fabricUp ? FABRIC_BASE : MOCK_BASE,
      voiceId: fabricUp ? "role" : "e2e-voice",
      voiceName: fabricUp ? "三处理-コユキ" : "E2E Voice",
      presetName: "默认声音",
    });

    const settingsPage = await context.newPage();
    await settingsPage.goto(`chrome-extension://${extensionId}/workbench.html?tab=settings`);
    await settingsPage.waitForLoadState("domcontentloaded");
    await settingsPage.getByRole("heading", { name: "让文章听起来像你想要的" }).waitFor();

    // 角色下拉：label 的 textContent 含 select 内 option 文本，getByLabel(exact) 匹配不到，直接取第 2 个 select（声音组）。
    const roleSelect = settingsPage.locator("select").nth(1);
    const voiceDeadline = Date.now() + 20_000;
    while (Date.now() < voiceDeadline) {
      if ((await roleSelect.locator("option").count()) > 1) break;
      await sleep(250);
    }
    const optionCount = await roleSelect.locator("option").count();
    log(`03 角色下拉共 ${optionCount} 项`);
    if (optionCount > 1) {
      await roleSelect.selectOption(fabricUp ? "role" : "e2e-voice");
      const selected = await roleSelect.inputValue();
      log(`03 已选角色 = ${selected}`);
    } else {
      log("03 角色列表未加载，仅展示已保存的 voiceId");
    }
    await settingsPage.evaluate(() => window.scrollTo(0, 0));
    await sleep(400);
    shots.push(await shoot(settingsPage, "03-provider-settings.png"));

    // ---- 05 本地缓存面板（同一页滚到文档底部，「本地存储」卡片完整入镜）
    await settingsPage.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
    });
    await sleep(400);
    shots.push(await shoot(settingsPage, "05-cache-panel.png"));

    const cacheUsage = await sendMessage(settingsPage, "cache/usage", undefined);
    log(`05 缓存用量：${cacheUsage.bytes} / ${cacheUsage.limitBytes} 字节`);
  } finally {
    await context.close();
    rmSync(userDataDir, { recursive: true, force: true });
    if (mock) mock.kill();
  }

  // 尺寸校验：CWS 要求 1280x800（或 640x400）。
  let failed = 0;
  for (const shot of shots) {
    const ok = shot.width === VIEWPORT.width && shot.height === VIEWPORT.height;
    if (!ok) failed += 1;
    console.log(`${ok ? "PASS" : "FAIL"} ${shot.name} ${shot.width}x${shot.height}`);
  }
  if (failed > 0) throw new Error(`${failed} 张截图尺寸不符 1280x800`);
  log(`完成，共 ${shots.length} 张，输出目录 ${OUT_DIR}`);
  for (const name of shots.map((shot) => shot.name)) {
    const file = resolve(OUT_DIR, name);
    console.log(`  ${name}  ${statSync(file).size} bytes`);
  }
}

main().catch((error) => {
  console.error(`[capture] 失败: ${error?.stack ?? error}`);
  process.exitCode = 1;
});
