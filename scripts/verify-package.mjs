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
 *   8. 生成 content manifest（每个条目的 SHA-256），写入 .output/SHA256SUMS
 *   9. 生成 ZIP 级哈希 .output/<zip 文件名>.sha256，供发布流水线校验整个包
 *
 * 用法：node scripts/verify-package.mjs
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";

/**
 * Offscreen 存在性探测使用 chrome.runtime.getContexts()（Chrome 116+），
 * 不再依赖 Chrome 150 才提供的 chrome.offscreen.hasDocument()，因此下限为 119。
 * 改这里之前先改 wxt.config.ts 与调用点，三处必须一致。
 */
const REQUIRED_MIN_CHROME_VERSION = "119";

const root = process.cwd();
const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
const zipName = `${pkg.name}-${pkg.version}-chrome.zip`;
const zipPath = resolve(root, ".output", zipName);

if (!existsSync(zipPath)) {
  console.error(`[verify] 缺少发布包: ${zipPath}\n先运行 pnpm zip`);
  process.exit(1);
}

/** 用系统 unzip 列条目；Windows 10+ 自带 tar，但 unzip 更直观。没有 unzip 时回退 tar。 */
function listZipEntries(file) {
  try {
    const output = execFileSync("unzip", ["-Z1", file], { encoding: "utf8" });
    return output.split(/\r?\n/).filter(Boolean);
  } catch {
    // Windows 的 bsdtar 能读 zip。
    const output = execFileSync("tar", ["-tf", file], { encoding: "utf8" });
    return output.split(/\r?\n/).filter(Boolean);
  }
}

function readZipEntryBuffer(file, entry) {
  try {
    return execFileSync("unzip", ["-p", file, entry]);
  } catch {
    return execFileSync("tar", ["-xOf", file, entry]);
  }
}

function readZipEntry(file, entry) {
  return readZipEntryBuffer(file, entry).toString("utf8");
}

const entries = listZipEntries(zipPath);
const entrySet = new Set(entries);
const errors = [];

// 1. 版本一致
const manifest = JSON.parse(readZipEntry(zipPath, "manifest.json"));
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
  const content = readZipEntry(zipPath, entry);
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
  ].filter(Boolean),
);
// 入口页面由 WXT 生成，检查存在的 HTML 都在 zip 里。
for (const entry of entries) {
  if (entry.endsWith(".html")) referenced.add(entry);
}
for (const file of referenced) {
  if (!entrySet.has(file)) errors.push(`manifest 引用的文件不在 zip 内: ${file}`);
}
const requiredHtml = ["background.js", "popup.html", "workbench.html", "offscreen.html"];
for (const file of requiredHtml) {
  if (!entrySet.has(file)) errors.push(`缺少必需文件: ${file}`);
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
  const image = readZipEntryBuffer(zipPath, entry);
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

// 4.2 许可文件：readability 与 dexie 是 Apache-2.0，分发时必须附许可证副本。
for (const file of ["LICENSE.txt", "THIRD_PARTY_NOTICES.md", "licenses/Apache-2.0.txt"]) {
  if (!entrySet.has(file)) errors.push(`缺少许可文件: ${file}（先运行 pnpm notices:sync）`);
}

// 5. source map
if (entries.some((entry) => entry.endsWith(".map"))) errors.push("zip 内含 .map 文件");
for (const entry of textEntries) {
  if (readZipEntry(zipPath, entry).includes("sourceMappingURL")) {
    errors.push(`${entry} 含 sourceMappingURL`);
  }
}

// 6. 内容校验和（基于解压后的文件内容，不受 zip 时间戳影响）
function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}
const checksumLines = [];
for (const entry of entries.filter((item) => !item.endsWith("/"))) {
  const content = readZipEntryBuffer(zipPath, entry);
  checksumLines.push(`${sha256(content)}  ${entry}`);
}
writeFileSync(resolve(root, ".output", "SHA256SUMS"), `${checksumLines.join("\n")}\n`, "utf8");

// 7. ZIP 级哈希：SHA256SUMS 记录的是 ZIP 内每个文件，不能用来校验 ZIP 自身。
// 下载者与发布流水线需要后者，两者用途不同，必须都生成。
const zipSha = sha256(readFileSync(zipPath));
const zipShaFile = `${zipName}.sha256`;
writeFileSync(resolve(root, ".output", zipShaFile), `${zipSha}  ${zipName}\n`, "utf8");

if (errors.length) {
  console.error("[verify] 发布包校验失败：");
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

console.log(`[verify] 发布包通过：${zipPath}`);
console.log(`[verify] ZIP SHA-256: ${zipSha}`);
console.log(
  `[verify] ${entries.filter((e) => !e.endsWith("/")).length} 个文件，校验和写入 .output/SHA256SUMS 与 .output/${zipShaFile}`,
);
