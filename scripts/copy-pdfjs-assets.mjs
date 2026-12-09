/**
 * 把 pdfjs-dist 的运行时静态资源复制到 public/pdfjs/。
 *
 * 为什么需要这一步：pdfjs-dist 的 worker 与 CMap 数据必须在运行时按 URL 加载，
 * 不能像普通模块一样被 Vite 打进 bundle。WXT 会把 public/ 原样复制到扩展根目录，
 * 因此扩展页里用 chrome.runtime.getURL("pdfjs/...") 就能取到。
 *
 * 资源策略：worker + cmaps 必需；standard_fonts 不复制（默认 useSystemFonts=true，
 * 缺失 Symbol/ZapfDingbats 只会 warn）。只做文本提取，不需要 wasm / iccs / image_decoders。
 *
 * 用法：node scripts/copy-pdfjs-assets.mjs
 * 接入：package.json 的 postinstall。clone 后执行 pnpm install 即自动生成；
 *       public/pdfjs/ 是构建产物，不进版本库（见 .gitignore）。
 * 幂等：每次先清空 public/pdfjs/ 再复制，源文件缺失时以非 0 退出。
 */
import { copyFile, mkdir, readFile, readdir, rm, stat } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sourceRoot = resolve(root, "node_modules/pdfjs-dist");
const targetRoot = resolve(root, "public/pdfjs");

// 与 src/core/extraction/pdf/pdf-text-extractor.ts 的 PDFJS_PARSER_VERSION 保持一致。
// 版本漂移会让 worker 与主模块协议不一致，宁可构建时直接失败。
const EXPECTED_VERSION = "6.5.438";

const FILES = [["build/pdf.worker.min.mjs", "pdf.worker.min.mjs"]];
const DIRS = [["cmaps", "cmaps"]];

function assertInsideRoot(target) {
  if (!target.startsWith(root + sep)) {
    throw new Error(`[pdfjs-assets] 目标路径越界: ${target}`);
  }
}

async function assertExists(path, label) {
  try {
    const info = await stat(path);
    if (info.isDirectory()) {
      const entries = await readdir(path);
      if (entries.length === 0) throw new Error("目录为空");
      return;
    }
    if (!info.isFile() || info.size === 0) throw new Error("不是非空文件");
  } catch (error) {
    throw new Error(`[pdfjs-assets] 缺少源资源 ${label}: ${path} (${error.message})`);
  }
}

async function copyDir(from, to) {
  await mkdir(to, { recursive: true });
  const entries = await readdir(from, { withFileTypes: true });
  for (const entry of entries) {
    const source = join(from, entry.name);
    const target = join(to, entry.name);
    if (entry.isDirectory()) {
      await copyDir(source, target);
    } else if (entry.isFile()) {
      await copyFile(source, target);
    }
  }
}

async function measure(dir) {
  let bytes = 0;
  let files = 0;
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      const nested = await measure(path);
      bytes += nested.bytes;
      files += nested.files;
    } else if (entry.isFile()) {
      bytes += (await stat(path)).size;
      files += 1;
    }
  }
  return { bytes, files };
}

async function main() {
  assertInsideRoot(targetRoot);
  await assertExists(sourceRoot, "pdfjs-dist");

  const installed = JSON.parse(await readFile(join(sourceRoot, "package.json"), "utf8")).version;
  if (installed !== EXPECTED_VERSION) {
    throw new Error(
      `[pdfjs-assets] pdfjs-dist 版本是 ${installed}，期望 ${EXPECTED_VERSION}；` +
        "升级前确认 worker 协议兼容并同步 PDFJS_PARSER_VERSION。",
    );
  }

  for (const [from, label] of FILES) await assertExists(join(sourceRoot, from), label);
  for (const [from, label] of DIRS) await assertExists(join(sourceRoot, from), label);

  // 每次重建，避免版本升级后残留旧 CMap。
  await rm(targetRoot, { recursive: true, force: true });
  await mkdir(targetRoot, { recursive: true });

  for (const [from, to] of FILES) {
    await mkdir(dirname(join(targetRoot, to)), { recursive: true });
    await copyFile(join(sourceRoot, from), join(targetRoot, to));
  }
  for (const [from, to] of DIRS) {
    await copyDir(join(sourceRoot, from), join(targetRoot, to));
  }

  const { bytes, files } = await measure(targetRoot);
  console.log(`[pdfjs-assets] 已复制 ${files} 个文件，共 ${bytes} 字节 -> ${targetRoot}`);
}

main().catch((error) => {
  console.error(error.message ?? error);
  process.exit(1);
});
