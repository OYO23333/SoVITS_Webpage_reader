/**
 * 把根目录的许可文件同步进 public/，让它们随发布 ZIP 一起分发。
 *
 * 为什么需要这一步：`@mozilla/readability` 与 `dexie` 是 Apache-2.0，打包进 ZIP 后
 * 必须向接收者提供许可证副本；只在仓库根放 LICENSE 不满足分发要求。
 * public/ 下的副本是构建产物，不进版本库（见 .gitignore），唯一来源仍是根目录。
 *
 * 用法：node scripts/sync-notices.mjs
 */
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

const root = process.cwd();

const files = [
  ["LICENSE", "public/LICENSE.txt"],
  ["THIRD_PARTY_NOTICES.md", "public/THIRD_PARTY_NOTICES.md"],
  ["licenses/Apache-2.0.txt", "public/licenses/Apache-2.0.txt"],
];

let failed = false;
for (const [from, to] of files) {
  const source = resolve(root, from);
  const target = resolve(root, to);
  if (!existsSync(source)) {
    console.error(`[notices] 缺少源文件: ${from}`);
    failed = true;
    continue;
  }
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(source, target);
}
if (failed) process.exit(1);
console.log(`[notices] 已同步 ${files.length} 个许可文件到 public/`);
