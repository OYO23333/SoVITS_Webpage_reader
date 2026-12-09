# GPT-SoVITS 阅读器

网页正文阅读器 + GPT-SoVITS 语音适配器 + 分句后台播放器。Chrome Manifest V3 / WXT / React / TypeScript / Dexie。

> 📣 面向用户的项目介绍与宣传页见 [`docs/overview.md`](docs/overview.md)。本文是开发手册；只想装上用的读者看下面的「安装（使用者）」一节。
>
> 🔒 隐私政策：[在线版](https://oyo23333.github.io/SoVITS_Webpage_reader/privacy.html) ｜ [PRIVACY.md](PRIVACY.md)

## 安装（使用者）

**前置条件**

1. Chrome 或 Edge **119 及以上**（Offscreen 存在性探测用 `chrome.runtime.getContexts()`，Chrome 116+ 提供；实际下限 119 由 PDF.js `6.5.438` 依赖的 `Promise.withResolvers` 决定，低于 119 在 PDF.js 初始化时会报错）。
2. 本机跑着 GPT-SoVITS Fabric，默认监听 `http://127.0.0.1:9881/v1`。扩展**不内置任何声音模型**，也不代你下载。

**安装步骤**

1. 到 [Releases](https://github.com/OYO23333/SoVITS_Webpage_reader/releases) 下载 `gpt-sovits-reader-0.2.1-chrome.zip`。
2. 解压到任意固定目录（解压后不要再移动或删除，扩展指向的就是这个路径）。
3. 打开 `chrome://extensions`，右上角开启「开发者模式」，点「加载已解压的扩展程序」，选中解压出来的目录（里面有 `manifest.json` 的那一层）。
4. 点扩展图标 → 「阅读工作台」→ 设置 → 填入 Fabric 地址（**必须带 `/v1`**，如 `http://127.0.0.1:9881/v1`）→ 读取角色 → 保存。
5. 首次读取角色或合成时，Chrome 会弹出主机访问授权气泡，点「允许」。拒绝后可在 `chrome://extensions` 的扩展详情里重新授权。

**校验下载**：Release 同时提供 `gpt-sovits-reader-0.2.1-chrome.zip.sha256`（整包）和 `SHA256SUMS`（解压后逐文件）。前者用于确认下载完整，后者用于确认包内每个文件未被改动，两者不可互替。

**不上架商店时的更新方式**：覆盖解压目录后，在 `chrome://extensions` 点该扩展的刷新按钮。

## 已实现

- 按需注入当前网页，优先朗读选区，否则使用 Readability 提取正文。
- 中英文分句、长句拆分、文章保存与阅读进度持久化。
- GPT-SoVITS Fabric OpenAI 兼容接口（`/v1/audio/voices` + `/v1/audio/speech`）与旧 api_v2 Profile 适配器（实验性，未真机验证）、WAV 签名校验、有限重试和超时取消。
- 当前句优先、后续句预取、会话失效、播放/暂停/停止/上一句/下一句、冷启动恢复。
- Offscreen Document 后台播放，Popup 关闭后继续。
- Popup 一键提取并朗读、Workbench 正文编辑/分句点读/历史与声音配置、页面内 Shadow DOM 浮层播控。
- 缓存键、事务化音频缓存、LRU、历史裁剪与文章历史隐藏。
- Vitest 单元测试、Playwright E2E 与 mock TTS 服务。

## 启动

```bash
pnpm install
```

`pdfjs-dist` 的 worker 与 CMap 需要在构建前复制到 `public/pdfjs/`。这件事挂在两个钩子上：

- `prebuild`：每次 `pnpm build` / `pnpm zip` 前都会跑，保证产物里一定有资源。
- `postinstall`：`pnpm install` 时跑一次。

`postinstall` 只在 pnpm 真正改动 `node_modules` 时触发；如果依赖已是最新（`Already up to date`），
它不会执行，`public/pdfjs/` 也不会被重建。所以 clone 之后只要跑过 `pnpm install && pnpm build`
就是完整的；只有在你手动删了 `public/pdfjs/`、或安装时用了 `--ignore-scripts` 的情况下，才需要
手动补一次 `node scripts/copy-pdfjs-assets.mjs`（或 `pnpm pdfjs:assets`）。`public/pdfjs/` 是
构建产物，不进版本库；缺少它时 PDF 文本提取会在运行时拿不到 worker。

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

Fabric 侧：在「其他 → API 与 MCP」开启「OpenAI 兼容接口」，默认 `http://127.0.0.1:9881/v1`。扩展侧：打开“声音设置”，接口类型选 Fabric，服务地址填到 `/v1`，点击“读取角色”选择角色（本机实测 `run_v1`），保存并做“连接测试与试听”。阅读入口包括 Popup 一键朗读、Workbench 编辑与页面浮层播控。

参考音频与参考文本在 Fabric「合成」页按角色管理；扩展固定请求 WAV，并在缓存键中包含角色 id。完整上手、排障与已知问题见 `docs/development.md`。

## 测试与发布

```bash
pnpm test           # 单元测试
pnpm test:coverage  # 单元测试 + 覆盖率
pnpm test:e2e       # 扩展 E2E（自动 build + prepare，mock TTS 不依赖真实 Fabric）
pnpm release:package  # 打包 + 校验发布物（ZIP + SHA256SUMS）
```

详见 `docs/testing-and-release.md`。E2E 用 Playwright Chromium 加载生产构建，覆盖工作台、播放控制、缓存、SW 冷启动恢复、Offscreen 重建、历史恢复和网页提取。

## 尚未验证/后续

- Fabric OpenAI 兼容接口已在本机实测（voices 与 speech 返回 WAV；扩展端连接测试与试听通过）；旧 `gpt-sovits-api-v2` 未在真实部署验证。
- Offscreen 重建、SW 冷启动和清缓存恢复已由 Chromium E2E 覆盖；原生权限弹窗、真实 Fabric 音质与 Windows Chrome 差异仍需人工验收。
- 自动权重切换、上传参考音频、完整任务历史、站点规则未实现；PDF 文本提取核心已落地
  （`src/core/extraction/pdf/`），但 PDF/EPUB 的打开入口与阅读器 UI 尚未接入。
- 旧 Profile 的参考音频使用服务端路径，不能填写浏览器 `C:\fakepath` 或上传文件路径。

更多说明见 `docs/`。

## 2026-12-08 测试与发布

- 已接入自动化测试环境：Vitest 单测 + 覆盖率、Playwright E2E、Mock TTS 服务。
- 打包发布：`pnpm release:package` 生成 ZIP、ZIP 级 `.sha256` 与包内逐文件 `SHA256SUMS`，CI 覆盖检查、构建、E2E、打包与 Release；16/48/128 图标已接入并校验。
- 当前单元测试 34 文件 197 项、E2E 28 项通过；覆盖率 80.81% statements/lines、76.69% branches、88.05% functions（2026-12-09 实测）。
- 最低浏览器版本：Chrome 119（Offscreen 探测改用 `chrome.runtime.getContexts()`，116+；下限 119 由 PDF.js `6.5.438` 的 `Promise.withResolvers` 决定）。
- 人工验收见 `docs/manual-acceptance.md`；测试与发布见 `docs/testing-and-release.md`。
