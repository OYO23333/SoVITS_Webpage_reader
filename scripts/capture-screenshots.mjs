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

/* ------------------------------------------------------- 演示 PDF（内联生成） */

/**
 * 04 号截图要展示「真实导入 PDF 后」的工作台，但商店截图不能依赖下载的样例文件。
 * 这里在脚本内联生成一份多页文字 PDF，结构与 tests/unit/extraction/pdf/make-pdf.ts 一致：
 * - 12pt Helvetica、14pt 行高，段间留一行空白 → 提取器按纵距识别段落
 * - Info 字典写 /Title 与 /Author，工作台标题直接来自 PDF 元数据
 * - 正文纯 ASCII，首行 73 字符（≥60），保证「正文前 60 字」完全落在第一行
 */
const PDF_FILE_NAME = "local-first-reading-demo.pdf";
const PDF_TITLE = "Local-First Reading: Extracting Text from PDFs";
const PDF_AUTHOR = "Reader Capture Fixture";
const PDF_LEAD = "Local-first reading keeps every document and every voice on your machine.";

const PDF_BODY = [
  `${PDF_LEAD} The extension extracts the text layer of a PDF, splits it into sentences, and sends only that text to the local GPT-SoVITS service. No business backend is involved, no account is created, and no article leaves the profile. Import starts from a button in the workbench: pick a file, wait for the parse, and the article appears in the editor with its sentences already cut. The parser walks the document page by page and rebuilds visual lines from the raw text items. Items are grouped by baseline, sorted by horizontal position, and joined with a space only when the gap suggests a word boundary. Chinese and Japanese paragraphs are joined without spaces, which keeps the sentence splitter on the right track. A scanned page with no text layer is reported as empty instead of being saved as a blank article. Encrypted files and files above fifty megabytes are refused before parsing, with a message that names the reason.`,
  "The extraction layer is small on purpose. It takes a byte array and returns pages, plain text, and a compact metadata record. The pdfjs worker and its CMap tables ship inside the extension, so parsing works with the network unplugged. A version guard keeps the worker and the parser on the same release. A mismatch fails loudly with a readable error rather than producing garbled text. Hyphenated line endings are preserved instead of guessed, because removing a hyphen can change a compound word. Blank lines and vertical gaps become paragraph breaks, and a paragraph is joined into one line before segmentation. The parser never renders a canvas, so extraction stays fast and its memory use stays bounded. Page numbers stay in the metadata, which leaves room for a page aware locator later.",
  "Segmentation keeps the original character offsets for every sentence. Those offsets drive the in page highlight and the resume position. Short fragments merge into a neighbour only inside the same paragraph, and the merged text is taken as a slice of the source. Long sentences are split at punctuation with a hard upper bound, so one huge paragraph cannot stall the queue. Segment text hashes feed the cache key, so identical sentences across documents share one audio entry. Changing the voice or the inference parameters invalidates the key without touching other entries. History rows store the sentence text and the cache key, never a copy of the audio. The default history limit is fifty rows and the setting is configurable.",
  "Synthesis requests run through a serial queue with a bounded number of workers. A retry policy covers transient failures and gives up on a clear client error. Each finished sentence is written to IndexedDB before the player advances. Playback state is persisted to session storage, so a recycled service worker can adopt the session instead of restarting it. A stale ordinal from an old session is discarded, and the current sentence advances only on a real ended event. The workbench shows two progress bars: one for synthesis readiness, one for reading position. Seeking to a sentence cancels the in flight load, and the replaced load returns without reporting an error. Stopping keeps the reading position, while closing the tab clears the session.",
  "Audio blobs live in IndexedDB and never leave the profile. A light metadata table tracks cache usage without loading the blobs themselves. Least recently used entries are evicted after a write, while the active cache key is protected. Every request has a timeout that also covers the response body. Error bodies are read up to sixteen kilobytes so a structured code can be parsed, and the summary shown to the reader is cut to three hundred bytes. Permissions for the local TTS host are requested on demand, never granted for all sites. The log records timing, status codes, and truncated error summaries, but never the article body, the reference text, or a token. User facing errors come from one catalogue, so a new code cannot ship without a readable message.",
  "PDF support is text first: there is no OCR, no annotation editing, and no handwriting recognition. Multi column layouts are read in visual order, which is not always the order the author intended. EPUB is not implemented in this release; the import path accepts PDF only. Large files are refused rather than streamed, because the parser needs the whole buffer. A PDF article cannot be edited in place, which keeps the import path read only. These limits are written down as scope, not filed as bugs.",
  "The reading surface is the page itself: the current sentence is highlighted in place, and the floating panel stays out of the way until it is needed. Highlight payloads carry a short quote, an occurrence index, and a character ratio, so repeated sentences land on the right node. The content script runs on a clone of the document, so the original page is never modified. A popup button extracts the current tab in one click, and the workbench opens with the text ready to edit. The reader never asks for permanent access to all sites; a tab is extracted only after an explicit action. Keyboard shortcuts start and stop playback without switching windows. Long articles are read from the cache on a second visit, which makes replay nearly instant. The interface stays in Chinese, while the audio model handles both Chinese and English text. Everything described here runs on one machine, and that is the point of the design.",
  "An import never overwrites the article that is already open. The new document is saved as its own record, and the editor switches to it after the parse finishes. A file that is not a PDF is rejected by its header bytes, not by its extension. An encrypted file stops at the first page and returns a message that says so. When the text layer is empty, the reader is told that OCR is not supported and the current article stays untouched. Every failure names the file and the step, so a reader can tell a broken file from a missing service. The import button stays disabled while a parse is running, which prevents two documents from racing into the same editor. A finished import is announced in the status line, and the sentence list is already filled when the notice appears.",
  "The test suite covers the parser with generated fixtures, so no sample file has to be checked in. Each fixture is built byte by byte: catalog, page tree, font, content streams, and an xref table written from real offsets. A fixture can therefore describe a blank page, a two page document, or a file with a broken header. Unit tests assert the page count, the paragraph split, and the sentence count, while the end to end tests drive the real extension in a real Chromium. The capture script that produced this screenshot imports the same kind of generated file, which is why the title and the first line here can be traced back to the fixture source. When a parser change lands, the fixtures grow with it, and a regression shows up as a failing count rather than a blurry screenshot.",
];

/** 附录用确定性模板补足页数，避免手写重复段落；同时让正文在编辑器里真的需要滚动。 */
const PDF_CHECK_VERBS = ["verifies", "records", "restores", "rejects", "keeps", "drops"];
const PDF_CHECK_OBJECTS = [
  "the article title",
  "the page count",
  "the paragraph offsets",
  "the cache key",
  "the session identifier",
  "the error code",
  "the voice fingerprint",
  "the reading position",
];

function buildDemoPdfParagraphs() {
  const appendix = ["Appendix: acceptance checklist for the import path."];
  for (let index = 0; index < 40; index += 1) {
    appendix.push(
      `Item ${index + 1}: the importer ${PDF_CHECK_VERBS[index % PDF_CHECK_VERBS.length]} ${
        PDF_CHECK_OBJECTS[index % PDF_CHECK_OBJECTS.length]
      } before the next step.`,
    );
  }
  return [...PDF_BODY, appendix.join(" ")];
}

function escapePdfText(text) {
  return text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

/** 按字符宽度折行；PDF 里一行不能超出版心，也不能把一个单词切断。 */
function wrapPdfLines(text, width = 74) {
  const lines = [];
  let current = "";
  for (const word of text.split(" ")) {
    if (!current) current = word;
    else if (current.length + 1 + word.length <= width) current += ` ${word}`;
    else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/** 生成多页文字 PDF（纯 ASCII、自带 xref），返回 Buffer 供 setInputFiles 使用。 */
function buildDemoPdf() {
  const paragraphs = buildDemoPdfParagraphs();
  const pages = [];
  let lines = [];
  let y = 740;
  const flushPage = () => {
    if (lines.length) pages.push(lines);
    lines = [];
    y = 740;
  };
  const pushLine = (text) => {
    if (y < 90) flushPage();
    lines.push({ x: 72, y, text });
    y -= 14;
  };
  for (const paragraph of paragraphs) {
    if (y < 90) flushPage();
    y -= 14; // 段间空白，提取器据此分段
    for (const line of wrapPdfLines(paragraph)) pushLine(line);
  }
  flushPage();

  const pageIds = pages.map((_, index) => 5 + index * 2);
  const contentIds = pages.map((_, index) => 6 + index * 2);
  const objects = [];
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Count ${pages.length} /Kids [${pageIds
    .map((id) => `${id} 0 R`)
    .join(" ")}] >>`;
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  objects[4] =
    `<< /Title (${escapePdfText(PDF_TITLE)}) /Author (${escapePdfText(PDF_AUTHOR)}) ` +
    "/Producer (capture-screenshots.mjs) >>";
  pages.forEach((pageLines, index) => {
    const content = pageLines
      .map(
        (line) => `BT /F1 12 Tf 1 0 0 1 ${line.x} ${line.y} Tm (${escapePdfText(line.text)}) Tj ET`,
      )
      .join("\n");
    objects[pageIds[index]] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] ` +
      `/Resources << /Font << /F1 3 0 R >> >> /Contents ${contentIds[index]} 0 R >>`;
    objects[contentIds[index]] =
      `<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`;
  });

  let pdf = "%PDF-1.4\n";
  const offsets = [];
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = Buffer.byteLength(pdf, "latin1");
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id += 1) {
    pdf += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R /Info 4 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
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

    // ---- 06 朗读历史（真实播放过才有数据；原 04，PDF 有了入口后让位给 04）
    const historyPage = await context.newPage();
    await historyPage.goto(`chrome-extension://${extensionId}/workbench.html?tab=history`);
    await historyPage.waitForLoadState("domcontentloaded");
    await historyPage.getByRole("heading", { name: "最近句子" }).waitFor({ timeout: 15_000 });
    await historyPage.getByText("缓存可用").first().waitFor({ timeout: 15_000 });
    shots.push(await shoot(historyPage, "06-history.png"));
    await historyPage.close();

    // 冻结网页文章的播放，再导入 PDF：PDF 是新文章，避免两篇文章抢同一个播放会话。
    await sendMessage(workbench, "playback/control", { action: "pause" });

    // ---- 04 PDF 导入与朗读（真实走 workbench 的导入入口，不伪造界面状态）
    const pdfBytes = buildDemoPdf();
    log(`演示 PDF 已生成：${pdfBytes.length} 字节，标题「${PDF_TITLE}」`);
    await workbench.goto(`chrome-extension://${extensionId}/workbench.html`);
    await workbench.waitForLoadState("domcontentloaded");
    await workbench.getByTestId("workbench-import-pdf").waitFor({ timeout: 20_000 });
    await workbench.getByTestId("workbench-pdf-input").setInputFiles({
      name: PDF_FILE_NAME,
      mimeType: "application/pdf",
      buffer: pdfBytes,
    });
    await workbench
      .getByTestId("workbench-notice")
      .filter({ hasText: PDF_TITLE })
      .waitFor({ timeout: 90_000 });
    await workbench.waitForFunction(
      (expected) => document.querySelector('[data-testid="article-title"]')?.value === expected,
      PDF_TITLE,
      { timeout: 30_000 },
    );

    const pdfArticle = (await sendMessage(workbench, "article/last", undefined)).find(
      (item) => item.sourceType === "pdf",
    );
    if (!pdfArticle) throw new Error("article/last 里没有 sourceType=pdf 的文章");
    const pdfDetail = await sendMessage(workbench, "article/get", { articleId: pdfArticle.id });
    const pdfHead = pdfDetail.article.rawText.slice(0, 60);
    if (pdfHead !== PDF_LEAD.slice(0, 60)) {
      throw new Error(`PDF 正文与夹具不一致：${pdfHead}`);
    }
    // 强校验：整篇正文必须逐字等于生成器拼出来的文本（空白归一化后比较），
    // 这样「截图里的文章确实是这个 PDF」不靠文件名，也不靠肉眼。
    const collapse = (value) => value.replace(/\s+/g, " ").trim();
    const expectedText = collapse(buildDemoPdfParagraphs().join(" "));
    const actualText = collapse(pdfDetail.article.rawText);
    if (actualText !== expectedText) {
      throw new Error(
        `PDF 正文与生成器文本不一致：期望 ${expectedText.length} 字，实际 ${actualText.length} 字`,
      );
    }
    log(
      `04 PDF 文章：title=「${pdfDetail.article.title}」sourceType=${pdfDetail.article.sourceType} ` +
        `chars=${pdfDetail.article.rawText.length} segments=${pdfDetail.segments.length} ` +
        `pages=${pdfDetail.article.extractionMeta?.pageCount}`,
    );
    log(`04 正文前 60 字：${pdfHead}`);

    await sendMessage(workbench, "playback/start", { articleId: pdfArticle.id, startOrdinal: 0 });
    const pdfState = await waitForProgress(
      workbench,
      (state) =>
        state.articleId === pdfArticle.id &&
        state.status === "playing" &&
        state.currentOrdinal >= 1,
    );
    await workbench.getByTestId("playback-status").waitFor();
    await workbench.locator(".reader-segments li.active").first().scrollIntoViewIfNeeded();
    await sleep(800);
    log(
      `04 状态：第 ${pdfState.currentOrdinal + 1}/${pdfState.totalSegments} 句，` +
        `合成就绪 ${pdfState.synthesisReadyCount}`,
    );
    shots.push(await shoot(workbench, "04-pdf-reading.png"));

    // 冻结 PDF 播放，再切到设置页。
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
