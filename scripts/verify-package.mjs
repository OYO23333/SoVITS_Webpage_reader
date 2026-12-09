/**
 * 发布包验收脚本。
 *
 * 检查对象是 `pnpm zip` 生成的 .output/gpt-sovits-reader-<version>-chrome.zip：
 *   1. ZIP 内 manifest 版本 == package.json 版本（唯一版本源）
 *   2. 不含开发产物：localhost:3000、@vite/client、virtual:wxt、content_security_policy
 *   3. 不含 host_permissions（生产包按需申请，不能常驻）
 *   4. 必须包含所有 manifest 引用的文件（background、popup、workbench、offscreen）
 *   5. 不包含 source map 与 sourceMappingURL
 *   6. minimum_chrome_version 等于代码实际要求的下限
 *   7. 含 Apache-2.0 组件的许可证副本与第三方声明
 *   8. 生成 content manifest（每个条目的 SHA-256），写入 .output/SHA256SUMS 与
 *      .output/content-manifest.json
 *   9. 生成 ZIP 级哈希 .output/<zip 文件名>.sha256，供发布流水线校验整个包
 *
 * ZIP 读取走 scripts/zip-archive.mjs 的纯 JS 实现：不再依赖系统 unzip / tar。
 * 旧实现在 Windows 上会失败两次——`unzip -p` 默认 1 MB maxBuffer 读不下 1.27 MB 的
 * pdf.worker.min.mjs，回退到 GNU tar 后它把 `C:\...` 当成远程主机
 * （`tar: Cannot connect to C: resolve failed`）。
 *
 * 用法：node scripts/verify-package.mjs
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { openZip } from "./zip-archive.mjs";

/**
 * Offscreen 存在性探测使用 chrome.runtime.getContexts()（Chrome 116+），
 * 不再依赖 Chrome 150 才提供的 chrome.offscreen.hasDocument()，因此下限为 119。
 * 改这里之前先改 wxt.config.ts 与调用点，三处必须一致。
 */
const REQUIRED_MIN_CHROME_VERSION = "119";

/** manifest 之外的必需文件：WXT 入口产物 + 内容脚本 + PDF 运行时资源。 */
const REQUIRED_FILES = [
  "background.js",
  "popup.html",
  "workbench.html",
  "offscreen.html",
  "reader.js",
  "pdfjs/pdf.worker.min.mjs",
];

/** 许可文件：readability 与 dexie 是 Apache-2.0，分发时必须附许可证副本。 */
const REQUIRED_LICENSE_FILES = ["LICENSE.txt", "THIRD_PARTY_NOTICES.md", "licenses/Apache-2.0.txt"];

const root = process.cwd();
const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
const zipName = `${pkg.name}-${pkg.version}-chrome.zip`;
const zipPath = resolve(root, ".output", zipName);

if (!existsSync(zipPath)) {
  console.error(`[verify] 缺少发布包: ${zipPath}\n先运行 pnpm zip`);
  process.exit(1);
}

function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

function fail(message, details = []) {
  console.error(message);
  for (const detail of details) console.error(`  - ${detail}`);
  process.exit(1);
}

let zip;
try {
  zip = openZip(zipPath);
} catch (error) {
  fail(`[verify] 无法读取发布包: ${zipPath}`, [error.message]);
}

const entries = zip.names;
const entrySet = new Set(entries);
const errors = [];

// 1. 版本一致
let manifest;
try {
  manifest = JSON.parse(zip.readText("manifest.json"));
} catch (error) {
  fail(`[verify] 发布包内 manifest.json 无法解析: ${error.message}`);
}
if (manifest.version !== pkg.version) {
  errors.push(`manifest.version(${manifest.version}) 与 package.json(${pkg.version}) 不一致`);
}

// 1.1 最低浏览器版本：缺失会让旧 Chrome 装上后在播放时抛 TypeError。
if (manifest.minimum_chrome_version !== REQUIRED_MIN_CHROME_VERSION) {
  errors.push(
    `manifest.minimum_chrome_version 为 ${manifest.minimum_chrome_version ?? "(未设置)"}，应为 ${REQUIRED_MIN_CHROME_VERSION}`,
  );
}

// 2. 开发产物
const textEntries = entries.filter(
  (entry) => /\.(js|html|json|css)$/.test(entry) && !entry.endsWith("/"),
);
const devMarkers = ["localhost:3000", "@vite/client", "virtual:wxt", "ws://localhost:3000"];
for (const entry of textEntries) {
  const content = zip.readText(entry);
  for (const marker of devMarkers) {
    if (content.includes(marker)) errors.push(`${entry} 含开发标记: ${marker}`);
  }
}

// 3. 生产 manifest 不应有常驻 host 权限或开发 CSP
if (manifest.host_permissions?.length) {
  errors.push(
    `manifest.host_permissions 不应出现在发布包: ${manifest.host_permissions.join(", ")}`,
  );
}
if (manifest.content_security_policy) {
  errors.push("manifest 含 content_security_policy（生产包应交给 Chrome 默认策略）");
}
if (manifest.side_panel || manifest.sidePanel) {
  errors.push("manifest 仍含 Side Panel 配置（本分支已移除）");
}

// 4. manifest 引用到的文件都在
const referenced = new Set(
  [
    manifest.background?.service_worker,
    manifest.action?.default_popup,
    manifest.options_page,
    manifest.options_ui?.page,
    ...Object.values(manifest.icons ?? {}),
    ...Object.values(manifest.action?.default_icon ?? {}),
  ].filter(Boolean),
);
// 入口页面由 WXT 生成，检查存在的 HTML 都在 zip 里。
for (const entry of entries) {
  if (entry.endsWith(".html")) referenced.add(entry);
}
for (const file of referenced) {
  if (!entrySet.has(file)) errors.push(`manifest 引用的文件不在 zip 内: ${file}`);
}
for (const file of REQUIRED_FILES) {
  if (!entrySet.has(file)) errors.push(`缺少必需文件: ${file}`);
}

// 4.0 内容脚本：reader.js 由 chrome.scripting 按需注入，不在 manifest 里，
// 因此单独确认；同时确认 PDF CMap 资源随包（缺了中文 PDF 会提取失败）。
if (!entries.some((entry) => entry.startsWith("pdfjs/cmaps/") && !entry.endsWith("/"))) {
  errors.push("缺少 PDF CMap 资源: pdfjs/cmaps/*（先运行 pnpm pdfjs:assets）");
}

// 4.1 图标：商店和工具栏都要求 16/48/128，且必须是真实 PNG 尺寸。
for (const size of ["16", "48", "128"]) {
  const entry = manifest.icons?.[size];
  if (!entry) {
    errors.push(`manifest.icons 缺少 ${size}px 图标`);
    continue;
  }
  if (!entrySet.has(entry)) {
    errors.push(`manifest.icons 引用的文件不在 zip 内: ${entry}`);
    continue;
  }
  const image = zip.read(entry);
  const isPng = image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (!isPng) {
    errors.push(`${entry} 不是 PNG 文件`);
    continue;
  }
  const width = image.readUInt32BE(16);
  const height = image.readUInt32BE(20);
  if (width !== Number(size) || height !== Number(size)) {
    errors.push(`${entry} 尺寸为 ${width}x${height}，应为 ${size}x${size}`);
  }
}

// 4.2 许可文件
for (const file of REQUIRED_LICENSE_FILES) {
  if (!entrySet.has(file)) errors.push(`缺少许可文件: ${file}（先运行 pnpm notices:sync）`);
}

// 4.3 默认语言包：manifest 声明了 default_locale，缺 _locales 会让 Chrome 拒绝加载。
if (manifest.default_locale) {
  const localeFile = `_locales/${manifest.default_locale}/messages.json`;
  if (!entrySet.has(localeFile)) errors.push(`缺少默认语言包: ${localeFile}`);
}

// 5. source map
if (entries.some((entry) => entry.endsWith(".map"))) errors.push("zip 内含 .map 文件");
for (const entry of textEntries) {
  if (zip.readText(entry).includes("sourceMappingURL")) {
    errors.push(`${entry} 含 sourceMappingURL`);
  }
}

// 6. 内容校验和（基于解压后的文件内容，不受 zip 时间戳影响）
// 条目顺序排序后再写：WXT 每次产出的 zip 内部顺序不稳定，不排序会让 SHA256SUMS
// 在内容完全相同的情况下逐次变化，diff 和产物比对就失去意义。
const fileEntries = entries.filter((entry) => !entry.endsWith("/")).sort();
const checksumLines = [];
const contentManifest = {};
for (const entry of fileEntries) {
  const content = zip.read(entry);
  const digest = sha256(content);
  checksumLines.push(`${digest}  ${entry}`);
  contentManifest[entry] = { sha256: digest, size: content.length };
}
writeFileSync(resolve(root, ".output", "SHA256SUMS"), `${checksumLines.join("\n")}\n`, "utf8");
writeFileSync(
  resolve(root, ".output", "content-manifest.json"),
  `${JSON.stringify({ version: pkg.version, fileCount: fileEntries.length, files: contentManifest }, null, 2)}\n`,
  "utf8",
);

// 7. ZIP 级哈希：SHA256SUMS 记录的是 ZIP 内每个文件，不能用来校验 ZIP 自身。
// 下载者与发布流水线需要后者，两者用途不同，必须都生成。
const zipSha = sha256(readFileSync(zipPath));
const zipShaFile = `${zipName}.sha256`;
writeFileSync(resolve(root, ".output", zipShaFile), `${zipSha}  ${zipName}\n`, "utf8");

if (errors.length) {
  fail("[verify] 发布包校验失败：", errors);
}

const zipBytes = statSync(zipPath).size;
console.log(`[verify] 发布包通过：${zipPath}`);
console.log(`[verify] ZIP 大小: ${zipBytes} 字节 (${(zipBytes / 1024 / 1024).toFixed(2)} MiB)`);
console.log(`[verify] ZIP SHA-256: ${zipSha}`);
console.log(
  `[verify] ${fileEntries.length} 个文件，校验和写入 .output/SHA256SUMS、.output/content-manifest.json 与 .output/${zipShaFile}`,
);
