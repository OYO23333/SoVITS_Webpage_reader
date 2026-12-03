# GPT-SoVITS 阅读器

网页正文阅读器 + GPT-SoVITS 语音适配器 + 分句后台播放器。Chrome Manifest V3 / WXT / React / TypeScript / Dexie。

## 已实现的基础骨架

- 按需注入当前网页，优先朗读选区，否则使用 Readability 提取正文。
- 中英文分句、长句拆分、文章与阅读进度持久化。原正文编辑与历史面板已随侧栏移除，等待新 UI 接入。
- GPT-SoVITS Fabric OpenAI 兼容接口（`/v1/audio/voices` + `/v1/audio/speech`）与旧 api_v2 Profile 适配器、WAV 签名校验、有限重试和超时取消。
- 当前句优先、后续句预取、会话失效、播放/暂停/停止/上一句/下一句。
- Offscreen Document 后台播放，Popup 关闭后继续。
- Popup / Options、声音预设、连接测试、缓存键与 LRU 基础函数；原侧栏已移除，阅读 UI 待重新开发。
- 分句、队列和 Provider 解析单元测试。

## 启动

```bash
pnpm install
```

开发模式（HMR）：

```bash
pnpm dev
```

保持终端运行，在 `chrome://extensions` 加载 WXT 打印的开发目录 `.output/chrome-mv3-dev`。开发端口固定 3000，`curl -I http://localhost:3000` 能返回 200 才说明 server 真的起来了。

生产模式：

```bash
pnpm compile
pnpm test
pnpm build
```

在 `chrome://extensions` 加载 `.output/chrome-mv3`。不要用生产目录跑 HMR，也不要把开发版脚本混进生产包；WXT 只在开发模式给 CSP 放行 `localhost:3000`。两个目录由 `wxt.config.ts` 的 `outDirTemplate`（含 `{{modeSuffix}}`）分开，`pnpm build` 不会覆盖开发版。

Fabric 侧：在「其他 → API 与 MCP」开启「OpenAI 兼容接口」，默认 `http://127.0.0.1:9881/v1`。扩展侧：打开“声音设置”，接口类型选 Fabric，服务地址填到 `/v1`，点击“读取角色”选择角色（本机实测 `run_v1`），保存并做“连接测试与试听”。原阅读侧栏已移除；正文提取、文章保存和分句播放协议仍保留，待新 UI 接入。

参考音频与参考文本在 Fabric「合成」页按角色管理；扩展固定请求 WAV，并在缓存键中包含角色 id。完整上手、排障与已知问题见 `docs/development.md`。

## 测试与发布

```bash
pnpm test           # 单元测试
pnpm test:coverage  # 单元测试 + 覆盖率
pnpm test:e2e       # 扩展 E2E（自动 build + prepare，mock TTS 不依赖真实 Fabric）
pnpm release:package  # 打包 + 校验发布物（ZIP + SHA256SUMS）
```

详见 `docs/testing-and-release.md`。E2E 用 Playwright Chromium 加载生产构建，覆盖工作台、播放控制、缓存、SW 冷启动恢复和网页提取。

## 尚未验证/后续

- Fabric OpenAI 兼容接口已在本机实测（voices 与 speech 返回 WAV；扩展端连接测试与试听通过）；旧 `gpt-sovits-api-v2` 未在真实部署验证。
- Offscreen、站点权限、连续播放和高亮仍需在目标 Chrome 实测。
- 自动权重切换、上传参考音频、完整任务历史、站点规则、PDF/EPUB 未实现。
- 旧 Profile 的参考音频使用服务端路径，不能填写浏览器 `C:\fakepath` 或上传文件路径。

更多说明见 `docs/`。

## 2026-12-05 测试与发布

- 已接入自动化测试环境：Vitest 单测 + 覆盖率、Playwright E2E（14 项）、Mock TTS 服务。
- 打包发布：`pnpm release:package` 生成 ZIP + SHA256SUMS，CI 流水线覆盖检查、构建、E2E、打包、Release。
- 详见 `docs/testing-and-release.md`。

## 2026-12-03 审查状态

- 当前分支 `refactor/remove-sidepanel`：已移除 Side Panel，Popup 仅保留播控和设置入口；新文章朗读需等新阅读 UI 接入。
- compile / lint / build / format:check 通过，生产 manifest 不含开发脚本或 Side Panel 权限。
- 原有 41 项单测通过；新增 2 项播放回归测试目前失败，分别覆盖停止后旧启动仍播放、冷启动暂停后不能继续。
- 其余已确认问题与修复建议见 `docs/development.md` 的「已知问题」。
