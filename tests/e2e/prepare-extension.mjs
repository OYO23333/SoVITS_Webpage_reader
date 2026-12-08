/**
 * 为 E2E 生成隔离的扩展副本：
 *   .output/chrome-mv3  ->  .output/chrome-mv3-e2e
 *
 * 只改副本的 manifest，补一条 mock TTS 的 host_permissions，
 * 让后台 fetch 能在没有用户点击授权弹窗的情况下访问 127.0.0.1:19881。
 * 生产包 .output/chrome-mv3 不受影响，发布物仍然没有常驻 TTS 主机权限。
 *
 * 设置 E2E_SOURCE_ZIP 时改为解开发布 ZIP，用来验证「用户真正下载到的那个包」
 * 也能跑完整 E2E，而不只是构建目录能跑。
 *
 * 注意：本机与 CI 都使用逐文件递归复制，不用 cpSync(recursive)。
 * 该机器上 cpSync 处理 .output/chrome-mv3 时进程会被静默终止（exit 127），
 * 逐文件复制可稳定完成。
 *
 * 用法（从仓库根目录）：node tests/e2e/prepare-extension.mjs [--port 19881]
 */
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";

const root = process.cwd();
const sourceDir = resolve(root, ".output/chrome-mv3");
const targetDir = resolve(root, ".output/chrome-mv3-e2e");
const sourceZip = process.env.E2E_SOURCE_ZIP ? resolve(root, process.env.E2E_SOURCE_ZIP) : null;
const portArgIndex = process.argv.indexOf("--port");
const port = Number(portArgIndex >= 0 ? process.argv[portArgIndex + 1] : 19881);

if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  console.error("[e2e] 端口无效");
  process.exit(1);
}
if (sourceZip) {
  if (!existsSync(sourceZip)) {
    console.error(`[e2e] 找不到发布 ZIP：${sourceZip}`);
    process.exit(1);
  }
} else if (!existsSync(resolve(sourceDir, "manifest.json"))) {
  console.error("[e2e] 缺少生产构建产物，请先运行 pnpm build");
  process.exit(1);
}

/** 逐文件递归复制。保留相对目录结构，跳过符号链接避免越界。 */
function copyTree(source, target) {
  mkdirSync(target, { recursive: true });
  for (const entry of readdirSync(source)) {
    const from = join(source, entry);
    const to = join(target, entry);
    const info = statSync(from);
    if (info.isDirectory()) copyTree(from, to);
    else if (info.isFile()) copyFileSync(from, to);
  }
}

rmSync(targetDir, { recursive: true, force: true });
if (sourceZip) {
  // 用 unzip 而不是 node 内置解压：本机与 CI 都有，且不需要额外依赖。
  mkdirSync(targetDir, { recursive: true });
  try {
    execFileSync("unzip", ["-q", "-o", sourceZip, "-d", targetDir], {
      stdio: "inherit",
    });
  } catch {
    console.error(
      "[e2e] 解压发布 ZIP 失败。Windows 请在 Git Bash 下运行（自带 unzip），或改用 pnpm build 的产物。",
    );
    process.exit(1);
  }
  console.log(`[e2e] 已从发布 ZIP 解出：${sourceZip}`);
} else {
  copyTree(sourceDir, targetDir);
}

const manifestPath = resolve(targetDir, "manifest.json");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const origin = `http://127.0.0.1:${port}/*`;

// 提取测试需要一个真实网页；把 mock TTS 同端口也当作文章测试页来源。
// 合并而不是覆盖，避免丢掉未来新增的 host 权限。
const extraOrigins = [origin, "http://127.0.0.1/*"];
manifest.host_permissions = Array.from(
  new Set([...(manifest.host_permissions ?? []), ...extraOrigins]),
);

// E2E 副本不能保留开发版 CSP；如果构建错了目录，这里直接失败。
if (manifest.content_security_policy) {
  console.error("[e2e] 构建产物含 CSP，可能误用了开发版目录");
  process.exit(1);
}

writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
console.log(`[e2e] 已生成 .output/chrome-mv3-e2e，host_permissions += ${origin}`);
