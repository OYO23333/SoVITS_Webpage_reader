/**
 * 用发布 ZIP 跑完整 E2E：被测对象是用户真正下载到的那个包，而不是构建目录。
 *
 * 用法（从仓库根目录）：
 *   pnpm test:e2e:zip                 # 自动找 .output 下唯一的 *-chrome.zip
 *   pnpm test:e2e:zip -- 路径.zip      # 指定 ZIP
 *   pnpm test:e2e:zip -- 路径.zip -g "干净 profile"
 *
 * 其余参数原样透传给 playwright test。
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd();
const outDir = resolve(root, ".output");
const args = process.argv.slice(2);
const explicit = args[0] && !args[0].startsWith("-") ? args.shift() : null;

function findZip() {
  if (!existsSync(outDir)) return null;
  const candidates = readdirSync(outDir).filter((name) => name.endsWith("-chrome.zip"));
  return candidates.length === 1 ? resolve(outDir, candidates[0]) : null;
}

const zip = explicit ? resolve(root, explicit) : findZip();
if (!zip || !existsSync(zip)) {
  console.error(
    "[e2e:zip] 找不到发布 ZIP。先运行 pnpm release:package，或把 ZIP 路径作为第一个参数传入。",
  );
  process.exit(1);
}

const result = spawnSync("pnpm", ["exec", "playwright", "test", ...args], {
  cwd: root,
  stdio: "inherit",
  shell: true,
  env: { ...process.env, E2E_SOURCE_ZIP: zip },
});
process.exit(result.status ?? 1);
