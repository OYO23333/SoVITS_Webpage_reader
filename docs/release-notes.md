# v0.2.1 — Page-jump fixes

Patch release for two page-navigation bugs introduced with v0.2.0 PDF support.

## Download

- `gpt-sovits-reader-0.2.1-chrome.zip` — unpack and load via "Load unpacked"
- `gpt-sovits-reader-0.2.1-chrome.zip.sha256` — whole-archive checksum
- `SHA256SUMS` — per-file checksums after unpacking

## Fixed

- **Jumping pages while paused now resumes from the target page.** The workbench used to move only the highlight; pressing "resume" restored the old ordinal and the highlight jumped back. Page jumps now update the playback session's current ordinal (persisted as paused), so resume starts at the page the user chose. No second source of truth is introduced.
- **Importing a PDF no longer hijacks playback from another article.** Jumping pages in the newly imported PDF while a different article was playing could switch the background session to the PDF. Page jumps now require the active session to belong to the current article.

## Tests

- Unit: paused jump updates the session ordinal and resume synthesizes the target ordinal.
- E2E: pause → jump to page 2 → resume stays on page 2 and does not jump back; cross-article PDF import keeps the original session.
- Full local result: 34 unit files / 197 cases, 28 E2E cases passed.

## 中文摘要

v0.2.1 修复 v0.2.0 PDF 页码导航的两个问题：暂停时跳页后点「继续」会回到旧位置，现在跳页会同步更新播放会话的当前 ordinal 并按 paused 持久化，继续从目标页开始；另一篇文章播放中导入 PDF 后跳页会抢占后台会话，现在跳页要求会话属于当前文章。新增单测与 E2E 覆盖，本地 34 文件 / 197 单测、28 项 E2E 全过。

# v0.2.0 — PDF reading, Chrome 119 and a sturdier release pipeline

Read web pages and PDFs with your **local** GPT-SoVITS voice. No login, no cloud, no article upload unless you point the service at a non-loopback address.

## Download

- `gpt-sovits-reader-0.2.0-chrome.zip` — unpack and load via "Load unpacked"
- `gpt-sovits-reader-0.2.0-chrome.zip.sha256` — whole-archive checksum
- `SHA256SUMS` — per-file checksums after unpacking

## Requirements

- Chrome / Edge **119+**. Offscreen detection now uses `chrome.runtime.getContexts()` (Chrome 116+); the 119 floor comes from PDF.js `6.5.438`, which needs `Promise.withResolvers`.
- GPT-SoVITS Fabric running locally, default `http://127.0.0.1:9881/v1`.
- No voice model is bundled; bring your own GPU and Fabric.

## Highlights

- **Chrome 119 support**: replaced `chrome.offscreen.hasDocument()` with `chrome.runtime.getContexts()` and synced all four version assertions (manifest, `verify-package.mjs`, CI, release-zip spec).
- **P0 fix — silent playback after Service Worker recycling**: restore now calls `ensureOffscreen()` inside `run()` before resuming; if the offscreen document cannot be recreated, playback degrades to `paused` instead of clearing the persisted session, so the position survives.
- **PDF reading**: PDF.js `6.5.438` with text-layer extraction, an import entry in the workbench, page-index tracking through segmentation, cache keys and navigation, and jump-to-page without auto-play. Scanned PDFs without a text layer get an explicit "possibly a scan, OCR not supported" notice instead of saving an empty article.
- **Release pipeline**: replaced the `unzip`/`tar` shell-out with a pure-JS ZIP parser (`scripts/zip-archive.mjs`), fixing Windows `ENOBUFS` failures; `SHA256SUMS` generation is reproducible.
- **Workbench horizontal overflow fixed**: the popup's global `main` styles no longer leak into the workbench layout.
- **Tests**: 34 unit-test files / 196 cases, plus the Playwright E2E suite.

## Known limitations

- No OCR for scanned PDFs.
- PDFs larger than 50 MB are rejected outright.
- Multi-column PDF reading order is not handled.
- PDFs imported before this release must be re-imported to gain page indexes.
- EPUB is not implemented yet.

## 中文摘要

v0.2.0 带来 PDF 阅读（PDF.js 6.5.438，导入、页码定位与跳页、扫描件提示）、Chrome 119 兼容（`runtime.getContexts()` 替换 `hasDocument()`，四处版本断言同步）、Service Worker 回收后恢复播放无声的 P0 修复，以及发布链路加固（纯 JS ZIP 解析器替换 unzip/tar，修复 Windows `ENOBUFS`，`SHA256SUMS` 可复现）。同时修复了 workbench 因 popup 全局样式导致的横向溢出。测试基线 34 文件 / 196 用例。已知限制：无 OCR、超过 50 MB 的 PDF 直接拒绝、多栏阅读顺序未处理、旧 PDF 需重新导入才有页码、EPUB 尚未实现。

# v0.1.1 — 配置与消息校验修复

> 本文件是 GitHub Release 的正文，每次发版更新；发版前确认内容对应的是当前 `package.json` 的版本。

把网页正文交给**本机**的 GPT-SoVITS 朗读。不登录、不联网、不上传正文——除非你把服务地址改到非 loopback。

## 下载

- `gpt-sovits-reader-0.1.1-chrome.zip` — 解压后用「加载已解压的扩展程序」安装
- `gpt-sovits-reader-0.1.1-chrome.zip.sha256` — 整包校验
- `SHA256SUMS` — 解压后逐文件校验

## 前置条件

- Chrome / Edge **119+**（Offscreen 探测用 `chrome.runtime.getContexts()`，Chrome 116+；下限 119 由 PDF.js `6.5.438` 的 `Promise.withResolvers` 决定。0.1.1 及更早版本的文档曾写 150，因当时依赖 `chrome.offscreen.hasDocument()`）
- 本机运行 GPT-SoVITS Fabric，默认 `http://127.0.0.1:9881/v1`
- 扩展**不内置声音模型**，需要你自备 GPU 与 Fabric

## 这个版本能做什么

- 一键提取当前网页正文（有选区时优先朗读选区），Readability 提取，中英混排按原文偏移分句
- 工作台里改正文、点句朗读、看文章历史与阅读进度
- 页面内浮层播控：当前句高亮、双进度（已就绪句数 / 当前句位置）
- 串行预取 + 当前句优先，切句不打断已排队的合成
- Offscreen 后台播放，关掉 Popup 继续读
- Service Worker 被回收后继续播放，恢复原句与偏移
- 音频缓存（IndexedDB，LRU，上限 512 MiB）、试听与正文播放互不干扰

## v0.1.1 修复与验证

- 配置保存不变量下沉到服务层，统一保证配置更新的边界与一致性。
- 收敛 base URL 规范化实现，避免地址处理逻辑分散。
- 消息层新增运行时载荷校验与 sender 策略；拒绝非法载荷及不允许的消息来源。
- 本地验证基线：29 个单元测试文件、156 项用例（v0.1.1 发布时点）；v0.2 W1 合入后已增至 30 文件 / 176 用例。E2E 与发布 ZIP 回归结果以本次发布验证为准。

## 已知限制

- **旧 `api_v2` Profile 标为实验性**：代码路径完整，但尚未在真实 GPT-SoVITS 部署上完成 WAV 真机验证。日常使用请选 Fabric（OpenAI 兼容）。
- 缓存上限固定 512 MiB，界面不可调。
- 只支持 Chrome / Edge，没有 Firefox 分支。
- 首次读取角色需要你在 Chrome 的授权气泡上点「允许」，这一步无法自动化。

## 校验安装包

```bash
sha256sum --check gpt-sovits-reader-0.1.1-chrome.zip.sha256   # 整包
unzip -q gpt-sovits-reader-0.1.1-chrome.zip -d extracted
cd extracted && sha256sum --check ../SHA256SUMS                # 包内逐文件
```

## 许可

MIT。第三方组件许可见包内 `THIRD_PARTY_NOTICES.md` 与 `licenses/`。

本项目是非官方第三方客户端，与 GPT-SoVITS 上游项目无隶属关系。**声音克隆与合成内容的使用责任由使用者承担**，请确保你拥有所使用声音的授权。
