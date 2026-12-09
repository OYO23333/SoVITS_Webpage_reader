# R1 测试基线 / PDF·EPUB 冲击面 / 商店合规现状

> 版本：v0.1.1（`package.json:3`）｜基线提交：`983412b`（`legion/delta`）｜实测日期：2026-12-09
> 环境：Windows 10 19044，Node v26.14.0，pnpm 10.0.0，Vitest 2.1.9，WXT 0.19.29
> 范围：本文件只记录事实与判断依据；本轮不修改任何测试或业务源码。
>
> **后续变化（2026-12-09 补注）**：本文记录的是 v0.1.1 历史基线（29 文件 / 156 用例），数字保留不改。截至 v0.2 W1 实现（commit `fa67c2d`，T-01 + T-02 + T-04 合入），基线已增至 **30 文件 / 176 用例**（T-02 +5、T-04 +10、T-01 +5），当前真实值见 `docs/development.md` 与 `docs/overview.md`。
>
> **再补注（2026-12-09，合并 `feat/pdf-wiring`）**：截至本次合并，基线为 **32 文件 / 190 用例**，`pnpm test` 全绿（`Duration 2.83s`）。增量来自 PDF 接线：新增 `tests/unit/extraction/pdf/pdf-article.test.ts`（13 例）与 `tests/unit/extraction/extract-article.test.ts`（1 例）。本文正文的 29/156 与表格中的逐文件数字仍是 v0.1.1 历史快照，不随之改动。
>
> **最新基线（2026-12-09，合并 `feat/pdf-pageindex`）**：截至本次合并，基线为 **34 文件 / 196 用例**，`pnpm test` 全绿（本机复跑 `Duration 4.95s`，耗时随机器波动，只记文件/用例数）。新增 `tests/unit/extraction/pdf/pdf-page-index.test.ts` 与 `tests/unit/cache/cache-key-page.test.ts`。§0 第 4 条“缓存键不加页码维度”的判断已被实际实现推翻：`createCacheKey` 增加可选 `pageIndex` 第四参，详见 `docs/product/prd-pdf-epub.md` §3.2。

## 0 结论摘要

1. **基线未退化**：`pnpm test` 实测 **29 个测试文件 / 156 项用例全部通过**，与 `docs/release-notes.md:34`、`docs/development.md:361` 记录的历史基线完全一致；无失败、无跳过、无用例增减。
2. **静态检查干净**：`pnpm compile` 通过（WXT 生成类型 671 ms）；`pnpm lint` 与 `pnpm format:check` 均 exit 0，无既存告警。本文档初次写入后曾因未格式化导致 `format:check` 报错，执行 Prettier 后恢复通过，不属于代码告警。
3. **PDF/EPUB 按“新增适配器 + 新增 `sourceType` 字面量”接入时，现有单测必然红 0 个**；但会触发 **1 处 TypeScript 编译错误**（`src/entrypoints/workbench/App.tsx:48`）和 **1 处运行时校验漏洞**（`src/messaging/validate.ts:14` 的 `SOURCE_TYPES` 白名单）。两者都不在现有单测覆盖范围内，`pnpm test` 会保持绿色，属于“测试没红但功能坏了”的盲区。
4. **缓存键不需要为 PDF 页码 / EPUB 章节增加维度**。现有键只由「文本 + 音色指纹 + 分段器版本」决定（`src/core/cache/cache-key.ts:14-35`），同一句在不同页/不同书命中同一键是正确行为；页码应进 `Article`/`ArticleSegment` 元数据与 `SourceLocator`，不进键。强行改签名会让 `tests/unit/cache/cache-key.test.ts` 的 4 个用例全部编译失败，并显著降低跨文档命中率。
5. **合规现状：主体材料齐备，商店提交物缺失**。LICENSE / PRIVACY.md / THIRD_PARTY_NOTICES / 图标均已具备；缺 **10 项**（8 项硬性/法律/发布一致性 + 2 项建议），其中最关键的是**可公开访问的隐私政策 URL、商店截图、single purpose 声明、逐条权限理由、数据使用披露**（CWS 联系邮箱 `qaqhh22333@Gmail.com` 已就位，待人工填入后台）。

## 1 基线数字（原文粘贴）

### 1.1 单元测试

命令：`pnpm test`（工作目录 `.worktrees/delta`）

```text
 Test Files  29 passed (29)
      Tests  156 passed (156)
   Duration  3.83s (transform 3.42s, setup 0ms, collect 7.05s, tests 4.27s, environment 4.66s, prepare 5.35s)
```

- 失败用例：**无**。
- 与历史基线对比：`docs/release-notes.md:34`「29 个单元测试文件、156 项用例」→ **持平**（+0 文件 / +0 用例），没有 spec 消失。
- 本轮不跑 `test:coverage`；覆盖率不是本任务要求，且历史覆盖率不作为当前基线。

各文件用例数（用于后续对比，单位：项）：

| spec                                                 | 用例 | spec                                                  | 用例 |
| ---------------------------------------------------- | ---- | ----------------------------------------------------- | ---- |
| `tests/unit/playback/playback-controller.test.ts`    | 26   | `tests/unit/cache/lifecycle.test.ts`                  | 8    |
| `tests/unit/providers/gpt-sovits.test.ts`            | 21   | `tests/unit/settings/settings-service.test.ts`        | 7    |
| `tests/unit/segmentation/segment-text.test.ts`       | 7    | `tests/unit/segmentation/scheduler.test.ts`           | 5    |
| `tests/unit/messaging/register.test.ts`              | 6    | `tests/unit/services/permission-service.test.ts`      | 6    |
| `tests/unit/floating/floating-panel.test.tsx`        | 6    | `tests/unit/provider/options-panel-embedded.test.tsx` | 5    |
| `tests/unit/cache/cache-key.test.ts`                 | 4    | `tests/unit/storage/article-service.test.ts`          | 4    |
| `tests/unit/storage/history-repository.test.ts`      | 4    | `tests/unit/settings/preset-revision.test.ts`         | 4    |
| `tests/unit/settings/inference-params.test.ts`       | 4    | `tests/unit/utils/error-catalog.test.ts`              | 4    |
| `tests/unit/player/progress-bar.test.tsx`            | 4    | `tests/unit/history/history-policy.test.ts`           | 4    |
| `tests/unit/services/offscreen-service.test.ts`      | 3    | `tests/unit/playback/playback-persistence.test.ts`    | 3    |
| `tests/unit/playback/playback-state.test.ts`         | 3    | `tests/unit/content/highlighter.test.ts`              | 3    |
| `tests/unit/queue/serial-queue.test.ts`              | 3    | `tests/unit/player/player-controls.test.tsx`          | 3    |
| `tests/unit/cache/voice-test-key.test.ts`            | 2    | `tests/unit/playback/highlight-target.test.ts`        | 2    |
| `tests/unit/messaging/audio-player-listener.test.ts` | 2    | `tests/unit/utils/error-summary.test.ts`              | 2    |
| `tests/unit/storage/history-migration.test.ts`       | 1    |                                                       |      |

### 1.2 静态检查

```text
> wxt prepare && tsc --noEmit
WXT 0.19.29
ℹ Generating types...
✔ Finished in 671 ms
```

```text
ESLint: No issues found
LINT_EXIT=0
All matched files use Prettier code style!
FMT_EXIT=0
```

既存告警：**无**。本轮除新增本文档外，未修改测试或业务源码。

### 1.3 本轮未执行

| 套件                                                                                              | 原因                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test:e2e`（5 个 spec：`tests/e2e/{cold-start,extract,options,playback,workbench}.spec.ts`） | 需真实 Chromium 加载生产构建（`tests/e2e/prepare-extension.mjs` 生成副本 + mock TTS 服务），本机跑会拉起浏览器与端口 19881；且 PDF/EPUB 未实现，E2E 无新增断言可跑。 |
| `pnpm test:real-tts`（2 个 spec：`tests/real-tts/{real-fabric,release-zip}.spec.ts`）             | 需本机 GPT-SoVITS Fabric 在 `http://127.0.0.1:9881/v1` 运行，并依赖已打包的 ZIP 产物；本轮为只读盘点，不构建发布物。                                                 |

CI 侧对照：`.github/workflows/ci.yml` 的 `check` job 跑 `compile / test:coverage / lint / format:check`，`build` job 额外断言生产 manifest 无 `host_permissions`、无开发 CSP、`minimum_chrome_version=150`，`e2e` job 在 xvfb 下跑扩展测试。

## 2 PDF/EPUB 冲击面

### 2.1 相关 spec 全路径与逐个判断

判断口径：

- **稳定**：PDF/EPUB 按“新增适配器 + 新增 `sourceType` 字面量”接入时不红，无需改动。
- **契约变更才红**：只有给 `Article`/`ArticleSegment`/`createCacheKey` 增必填字段或改签名才红。
- **必然红**：当前接入方式下就会失败（编译或运行）。

| #   | spec（全路径）                                        | 结论             | 依据                                                                                                                                                                                                                                                              |
| --- | ----------------------------------------------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `tests/unit/segmentation/segment-text.test.ts`        | 稳定             | 纯文本进出，断言 `charStart/charEnd` 可回切原文；不涉及来源类型。风险在**行为**不在断言：`PARAGRAPH_SEPARATOR`（`src/core/segmentation/segment-text.ts:22`，匹配连续换行或单个换行）把单个换行也当段落分隔，PDF 文本层按视觉行输出 `\n` 时会产生大量 <12 字碎片。 |
| 2   | `tests/unit/segmentation/scheduler.test.ts`           | 稳定             | 只测队列启停/接管/预取上限，与文档格式无关。                                                                                                                                                                                                                      |
| 3   | `tests/unit/cache/cache-key.test.ts`                  | **契约变更才红** | 4 个用例都以 `createCacheKey(provider, preset, text)` 三参调用（`tests/unit/cache/cache-key.test.ts:29-90`）。若为页码/章节加必填维度，4 个用例全部编译失败。                                                                                                     |
| 4   | `tests/unit/cache/lifecycle.test.ts`                  | **契约变更才红** | 8 个用例手工构造 `ArticleInput`（`sourceType: "manual"`，`:127`、`:174`）。给 `Article` 加必填字段会红；加可选字段不红。                                                                                                                                          |
| 5   | `tests/unit/cache/voice-test-key.test.ts`             | 稳定             | 只测试听键前缀隔离。                                                                                                                                                                                                                                              |
| 6   | `tests/unit/playback/playback-controller.test.ts`     | **契约变更才红** | 26 个用例基于单 `articleId` 会话与 ordinal 连续性（如「连续启动只让最新文章进入播放」`:334`）。若 PDF 改为“一个文件一个 Article、跨章节续播”就需改夹具；若“一章一个 Article”则稳定。                                                                              |
| 7   | `tests/unit/playback/playback-persistence.test.ts`    | 稳定             | 只测 `storage.session` 写入顺序与缺失记录。                                                                                                                                                                                                                       |
| 8   | `tests/unit/playback/playback-state.test.ts`          | 稳定             | 状态机纯函数。                                                                                                                                                                                                                                                    |
| 9   | `tests/unit/playback/highlight-target.test.ts`        | 稳定             | 只测文本定位载荷（occurrenceIndex / charRatio）。PDF 无 DOM 文本层属于**新场景无覆盖**，不是现有断言失败。                                                                                                                                                        |
| 10  | `tests/unit/content/highlighter.test.ts`              | 稳定             | jsdom 中的页面定位；PDF/EPUB 在 Workbench 内渲染，不走该路径。                                                                                                                                                                                                    |
| 11  | `tests/unit/services/offscreen-service.test.ts`       | 稳定             | 只测 `createDocument` 并发/中止；与文档格式无关。                                                                                                                                                                                                                 |
| 12  | `tests/unit/messaging/audio-player-listener.test.ts`  | 稳定             | 只测 `offscreen/control` 载荷校验与来源。                                                                                                                                                                                                                         |
| 13  | `tests/unit/messaging/register.test.ts`               | 稳定             | 测 sender 策略与 `settings/update` 载荷校验；未覆盖 `article/create` 的 `sourceType` 白名单（见 2.2）。                                                                                                                                                           |
| 14  | `tests/unit/providers/gpt-sovits.test.ts`             | 稳定             | 21 个用例测 WAV 签名、超时、4096 字符上限等。分段上限 `MAX_SEGMENT_LENGTH = 180`（`src/core/segmentation/constants.ts:3`），PDF 长章节不会触达 4096 拒绝分支。                                                                                                    |
| 15  | `tests/unit/provider/options-panel-embedded.test.tsx` | 稳定             | 声音设置 UI，与文档来源无关。                                                                                                                                                                                                                                     |
| 16  | `tests/unit/services/permission-service.test.ts`      | 稳定             | 只测 base URL 规范化（`src/services/permission-service.ts:6` 仅转发 `canonicalizeBaseUrl`）。                                                                                                                                                                     |
| 17  | `tests/unit/storage/article-service.test.ts`          | **契约变更才红** | 4 个用例断言 `[sourceUrl+contentHash]` 去重（`:20-35`）。加必填字段或改去重键会红；PDF 用内容哈希做身份则稳定。                                                                                                                                                   |
| 18  | `tests/unit/storage/history-repository.test.ts`       | **契约变更才红** | 夹具直接构造完整 `Article` 字面量（`:6-19`），给 `Article` 加必填字段会红；加可选字段不红。                                                                                                                                                                       |

**计数**：相关 spec 共 **18 个文件**；必然红 **0 个**；契约变更才红 **5 个**（第 3、4、6、17、18 条）；稳定 **13 个**。

> 说明：`tests/unit` 下**没有 extraction 目录的 spec**，正文提取只在 `tests/e2e/extract.spec.ts` 间接验证（`:24` 依赖 Readability 判定正文）。PDF/EPUB 适配器是纯新增模块，当前零覆盖。

### 2.2 必然红的那一处不在单测里：编译与运行时校验

这两处 `pnpm test` 抓不到，但 `pnpm compile` 与真实运行会挂：

1. **编译错误**：`src/entrypoints/workbench/App.tsx:26` 把状态收窄为字面量联合 `useState<"page" | "selection" | "manual">`，`:48` 执行 `setSourceType(saved.article.sourceType)`。给 `SourceType`（`src/types/article.ts:1`）加 `"pdf" | "epub"` 后，此处报 TS2345（`SourceType` 不可赋给窄联合）。CI 的 `check` job 第一步就是 `pnpm compile`，会直接红。
2. **运行时校验漏洞**：`src/messaging/validate.ts:14` 的 `SOURCE_TYPES = ["page", "selection", "manual"]` 是 `article/create` 的白名单（`:65-73`、`:231`）。不同步更新，扩展内所有 PDF/EPUB 文章的保存请求都会被判为「消息载荷格式无效」，而现有 156 项单测没有任何一条覆盖它。

### 2.3 缓存键是否需要扩展维度

**结论：不需要。页码/章节不能进缓存键。**

证据与理由：

- 键的构成是 `cacheVersion / providerType / baseUrl / apiProfile / normalizedText / voicePreset* / inferenceParams / segmenterVersion`（`src/core/cache/cache-key.ts:14-35`），不含 `sourceType`、`articleId`、页码、章节。
- 音频内容只由「文本 + 音色 + 推理参数 + 分段器版本」决定。同一句出现在 PDF 第 3 页与第 7 页，产出音频完全相同，**命中同一键是正确复用**，不是碰撞。
- 需要区分的场景是“同句不同音色/不同推理参数”，现有 `voicePresetRevision` 与 `inferenceParams` 已覆盖（`tests/unit/cache/cache-key.test.ts:35-60` 已断言语速/角色/修订/辅助参考/seed 变化使键失效）。
- 若把页码/章节塞进键：① `createCacheKey` 需改签名，`tests/unit/cache/cache-key.test.ts` 4 个用例（`:29-90`）全部编译失败；② 跨文档、跨页重复句的命中率归零，512 MiB 上限（`src/types/settings.ts:23`）会更快触发 LRU；③ `CACHE_VERSION` 必须递增到 5，线上旧缓存整体失效。
- 页码/章节应落在数据模型侧：`Article.extractionMeta`（`src/types/article.ts:29`）与 `SourceLocator`（`:9-13`，可扩 `pageIndex` / `chapterHref`），供续播与高亮定位使用。

唯一需要扩维度的假设场景：按章节切换音色（如“旁白/对话”双音色）。那时维度应加在 **preset** 上（`voiceId` 已进键），而不是页码。

### 2.4 建议新增 spec（文件名 / 覆盖点 / 断言什么）

| #   | 文件名                                                    | 覆盖点                | 断言                                                                                                      |
| --- | --------------------------------------------------------- | --------------------- | --------------------------------------------------------------------------------------------------------- |
| 1   | `tests/unit/extraction/pdf-extract.test.ts`               | PDF 文本层清洗        | `rawText` 不含 `Page 3 of 12` 一类页眉页脚；行尾连字符被合并；段落以 `\n\n` 分隔                          |
| 2   | `tests/unit/extraction/epub-extract.test.ts`              | EPUB spine 顺序与标题 | 章节按 `spine` 顺序输出；`title` 取自 nav/toc；正文不含标签与样式文本                                     |
| 3   | `tests/unit/segmentation/pdf-linebreak.test.ts`           | 硬换行合并            | 单换行不产生 <12 字碎片；跨行句子合并为一个 segment；`charStart/charEnd` 连续且可回切原文                 |
| 4   | `tests/unit/storage/article-document.test.ts`             | 文档级身份与去重      | 同一 PDF 二次导入复用 `articleId`；正文变化时新建；无 URL 的本地文件用内容哈希做 `sourceUrl` 代理         |
| 5   | `tests/unit/messaging/article-input-source-types.test.ts` | `SOURCE_TYPES` 白名单 | `article/create` 接受 `pdf`/`epub`；未知 `sourceType` 返回「消息载荷格式无效」                            |
| 6   | `tests/unit/playback/chapter-transition.test.ts`          | 章节边界续播          | 一章 `ended` 后 `next()` 进入下一章首句；`sessionId` 不变；`ordinal` 规则与实现契约一致（连续或按章重置） |
| 7   | `tests/unit/cache/page-independence.test.ts`              | 键不含页码            | 同句在 page 3 / page 7 命中同一 `cacheKey`；两本书中同句也命中同一键                                      |
| 8   | `tests/unit/playback/highlight-pdf.test.ts`               | 无 DOM 文本层         | 高亮请求返回“无目标”且不抛错；不影响播放推进                                                              |
| 9   | `tests/unit/providers/long-chapter.test.ts`               | 长章节切分护栏        | 任意章节切分后每段 < 180 字且 < 4096 字符，Fabric 请求不会命中 `TEXT_TOO_LONG`                            |
| 10  | `tests/unit/workbench/document-import.test.tsx`           | 文件导入入口          | 选择 `.pdf`/`.epub` 走对应适配器；解析失败给出 `toUserMessage` 可读错误                                   |

E2E 侧建议（本轮不实现）：`tests/e2e/pdf-import.spec.ts`、`tests/e2e/epub-import.spec.ts`，验证 Workbench 文件选择 → 分句 → mock TTS 播放全链路。

### 2.5 权限影响

PDF/EPUB 若通过 **Workbench 文件选择器（File API）** 导入，则**不需要新增任何 manifest 权限**，不触发商店权限复审。若试图从 `chrome://extensions` 打开本地 `file://` 或依赖 Chrome 内置 PDF 查看器注入脚本，则不可行：内置查看器是插件框架，内容脚本注入不进去；且 `optional_host_permissions` 目前只有 `http://*/*`、`https://*/*`（`wxt.config.ts:35`），`file://` 不在可申请范围内。结论：走文件选择器，权限零变更。

## 3 商店合规：已具备 / 缺失

### 3.1 已具备

| 项                                          | 证据                                                                                                                           |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 许可证类型                                  | MIT（`LICENSE:1`）                                                                                                             |
| 版权年份与权利人                            | `Copyright (c) 2026 OYO23333`（`LICENSE:3`）                                                                                   |
| 隐私政策覆盖本地 TTS 数据流                 | `PRIVACY.md:24-38`（数据处理表）、`:40-51`（网络请求，含非 loopback 时正文离开本机的提示）                                     |
| 隐私政策覆盖 optional host permissions 用途 | `PRIVACY.md:64-74`「可选主机权限｜访问你配置的 TTS 服务地址｜逐 origin，由你授权」                                             |
| 隐私政策覆盖缓存数据                        | `PRIVACY.md:30`（音频缓存 512 MiB）、`:80-86`（清缓存路径）                                                                    |
| 隐私政策覆盖卸载后数据留存                  | `PRIVACY.md:104-108`「卸载扩展：浏览器会删除该扩展的全部本地存储」                                                             |
| 隐私政策含联系方式                          | `PRIVACY.md` §10（152-157 行，`qaqhh22333@Gmail.com` + GitHub Issues）；仅覆盖“政策联系方式”，不等于 CWS 后台联系邮箱          |
| 远程代码声明                                | `PRIVACY.md:130-132`；生产 manifest 由 CI 断言无开发 CSP（`.github/workflows/ci.yml:62-70`）                                   |
| 儿童条款                                    | `PRIVACY.md:138-142`                                                                                                           |
| 第三方许可：readability 0.6.0 Apache-2.0    | `THIRD_PARTY_NOTICES.md:16`，全文声明 `:49-65`                                                                                 |
| 第三方许可：dexie 4.x Apache-2.0            | `THIRD_PARTY_NOTICES.md:17`，全文声明 `:31-47`                                                                                 |
| 第三方许可：react / react-dom 19.x MIT      | `THIRD_PARTY_NOTICES.md:18-19`，`:67-70`                                                                                       |
| 第三方许可：zustand 5.x MIT                 | `THIRD_PARTY_NOTICES.md:20`                                                                                                    |
| 不内置模型/声音素材的边界声明               | `THIRD_PARTY_NOTICES.md:74-99`                                                                                                 |
| 图标 16/48/128                              | `public/icons/icon-{16,48,128}.png`；manifest 接线 `wxt.config.ts:29-33`、`:39-43`                                             |
| description ≤132 字符                       | `wxt.config.ts:21`，实测 28 字符                                                                                               |
| 最低浏览器版本                              | `minimum_chrome_version: "150"`（`wxt.config.ts:25`），CI 断言（`.github/workflows/ci.yml:67`）                                |
| 权限最小化                                  | 仅 `storage / activeTab / scripting / offscreen`（`wxt.config.ts:34`），无 `<all_urls>`，无 `host_permissions`                 |
| 无 `storage.sync`（无云端数据外传）         | `src/` 仅使用 `storage.local` 与 `storage.session`（`src/core/playback/playback-persistence.ts:22-47`），全仓无 `storage.sync` |
| 数据披露口径                                | 无账号、无遥测、无业务后端（`PRIVACY.md:16-22`）                                                                               |

### 3.2 缺失（按可执行动作列出）

| #   | 缺失项                                | 证据                                                                                                                                                | 可执行动作                                                                                                                                                   |
| --- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | 隐私政策**可公开访问 URL** 未落地     | `README.md` 全文无 `PRIVACY` 引用；manifest 无 `homepage_url`；2026-12-09 `curl` 仓库主页与 `raw/main/PRIVACY.md` 均返回 404（仓库可能为私有）      | 把 `PRIVACY.md` 发布为公开页面（GitHub Pages、公开仓库 blob 或独立站点），在 CWS 后台填 URL，并在 README 顶部加链接。不要填当前 404 的 GitHub 链接。         |
| 2   | 商店截图 0 张                         | 仓库无 `store-assets/` 或截图目录；`docs/testing-and-release.md:163` 明写「仍需单独准备截图」                                                       | 准备 1–5 张 **1280×800**（或 640×400）PNG：①工作台正文分句 ②播放浮层 ③声音设置 ④历史列表 ⑤缓存用量。CWS 最低 1 张，建议 5 张。                               |
| 3   | single purpose 一句话声明             | 无 `CHROMEWEBSTORE.md`                                                                                                                              | 写入商店表单：`Reads the article you choose and reads it aloud through your own local GPT-SoVITS service.`                                                   |
| 4   | 逐条权限理由文案                      | 无 `CHROMEWEBSTORE.md`；`docs/testing-and-release.md:190` 列为待办                                                                                  | 粘贴第 4 节草稿到 CWS「Permission justification」各字段。                                                                                                    |
| 5   | CWS 联系邮箱                          | `PRIVACY.md` §10 已填 `qaqhh22333@Gmail.com`；GitHub Issues 标注仓库公开后启用，不作唯一入口                                                        | 在 CWS 开发者账号「联系邮箱」与商品页支持邮箱字段各填一次，并从外部邮箱发信验证可达。                                                                        |
| 6   | CWS 数据使用披露（Privacy practices） | 仓库无提交记录，无法核验                                                                                                                            | 在后台勾选/说明：处理 **Website content**（用户主动选择的正文）；仅发送到用户配置的 TTS 端点；不向开发者传输、不出售、不用于广告或信用评估；无账号、无遥测。 |
| 7   | `scheduler 0.28.0` 未列入第三方声明   | `pnpm list --prod --depth=2` 显示 `react-dom 19.3.1 └── scheduler 0.28.0`；`THIRD_PARTY_NOTICES.md:14-20` 表内无此项                                | 在依赖表加一行：scheduler 0.28.0，MIT，Copyright (c) Meta Platforms, Inc. and affiliates。                                                                   |
| 8   | README 版本/测试数字漂移              | `README.md:16`、`:22` 写 `gpt-sovits-reader-0.1.0-chrome.zip`，实际 `package.json:3` 为 `0.1.1`；`README.md:89` 写「28 文件 142 项」，实测 29 / 156 | 两处文件名改为 `0.1.1`；第 89 行改为「29 个文件 156 项」。                                                                                                   |
| 9   | 小型宣传图（建议项）                  | 无 440×280 素材                                                                                                                                     | 可选，用于 featured 位；不影响审核。                                                                                                                         |
| 10  | 商店详细描述文案（建议项）            | 无 `CHROMEWEBSTORE.md`                                                                                                                              | 用 `docs/overview.md` 的产品段落改写为 3 段：功能 / 前置条件（本机 Fabric + Chrome 150）/ 隐私一句话。                                                       |

**计数：缺失 10 项，其中 1–8 为硬性/法律/发布一致性项，9–10 为建议项。**

## 4 权限理由文案草稿（英文，可直接粘贴 CWS）

> 对应 `wxt.config.ts:34-35` 的 `permissions` 4 项与 `optional_host_permissions` 1 项。

**storage**

> Stores the user's reading settings, article text, reading progress, sentence history, and cached audio inside the browser. All of this data stays on the user's device; nothing is uploaded to the developer. The extension has no account system and no backend.

**activeTab**

> Grants temporary access to the current tab only after the user clicks the extension icon, so the extension can read the article the user chose to listen to. No persistent access to browsing activity is requested, and the permission expires when the tab is closed or navigated away.

**scripting**

> Injects the bundled `reader.js` content script into the active tab on demand to extract the article body, render the reading overlay, and highlight the sentence currently being spoken. Injection happens only on an explicit user action (icon click, keyboard shortcut, or workbench action), never on page load.

**offscreen**

> Creates a single offscreen document that hosts an `HTMLAudioElement`, because Manifest V3 service workers cannot play audio. This keeps playback running after the popup closes. The offscreen document plays only audio returned by the TTS endpoint the user configured and holds no other data.

**optional host permissions (`http://*/*`, `https://*/*`)**

> Requested at runtime, one origin at a time, only for the GPT-SoVITS service address the user enters in settings (default `http://127.0.0.1:9881/v1`). It is needed to call the user's own TTS endpoints (`/audio/voices`, `/audio/speech`) from the extension background. The extension never contacts any origin the user has not explicitly approved, and no host permission is granted at install time.

---

## 附：复现命令

```bash
cd .worktrees/delta
pnpm compile
pnpm test
pnpm lint
pnpm format:check
```
