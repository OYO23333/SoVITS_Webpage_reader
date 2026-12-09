# PDF / EPUB 阅读 PRD（Part 2）

> 版本基线：0.1.1（`package.json:3`）；本文是功能规格，正文描述的是目标契约，**实现进度以下面这段为准**。
> 用户群：极客玩家优先；首发功能：本地 PDF / EPUB 阅读。协议：MIT 保留，并预留服务型 Freemium 边界。
> 本文依据：`docs/product/test-baseline.md`（R1）；当前 Article、缓存键、Workbench 与消息校验源码。除进度表里标为已实现的部分，其余仍为目标契约，不能误读为现有行为。

## 0. 实现进度（2026-12-09，合并 `feat/pdf-pageindex` 后）

| 范围                                         | 状态     | 落点                                                                                                                                                                                                                                                                  |
| -------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PDF 文本层提取（纯库）                       | 已实现   | `src/core/extraction/pdf/pdf-text-extractor.ts`；pdfjs `6.5.438`，按 y 聚行、按纵距分段，输出 `pageCount`/`emptyTextLayer`                                                                                                                                            |
| PDF 接入 `extract-article.ts`                | 已实现   | `isPdfBinary` / `extractPdfArticle` / `mapPdfExtractionError`；标题取 PDF `Info.Title`，缺失回退文件名，再回退「PDF 文档」                                                                                                                                            |
| Workbench 导入入口                           | 已实现   | 「导入 PDF」按钮 + 隐藏 file input；`sourceType: "pdf"`；成功提示「已导入《…》，可以开始朗读了。」                                                                                                                                                                    |
| pdf.js worker / cmaps 进生产包               | 已实现   | `.output/chrome-mv3/pdfjs/pdf.worker.min.mjs` 与 `pdfjs/cmaps/*.bcmap`，不走 CDN                                                                                                                                                                                      |
| 错误码                                       | 已实现   | `src/utils/error-catalog.ts` 的 `PDF_*`，统一经 `toUserMessage()` 展示                                                                                                                                                                                                |
| 商店截图（PDF 真实导入）                     | 已实现   | `docs/store/screenshots/04-pdf-reading.png`，由 `scripts/capture-screenshots.mjs` 生成                                                                                                                                                                                |
| **EPUB 解析 / 章节续播**                     | **未做** | 本 PRD 的 P3、US-03、US-08 及 `epub` 相关字段仍为设计                                                                                                                                                                                                                 |
| PDF 页码定位（US-02）、按页跳转（US-06）     | 已实现   | `page-offsets.ts` 按页拼接并产出 `PageOffset[]`（`pageNumber` 1 起 + `startChar/endChar`）；`sourceLocator.pageIndex` 写 1 起页码；`page-navigation.ts` 的 `findOrdinalForPage` 跳到该页首个分句，空页向后顺延；Workbench 显示「第 N / M 页」、跳页输入与 `P{n}` 徽标 |
| 扫描件 OCR、PDF 批注/写回、文件去重（US-05） | 未做     | 与 §1 非目标一致：无文本层时只提示，不保存空文章                                                                                                                                                                                                                      |
| 大文件保护（T-17 口径）                      | 部分     | 目前是工作台里 >50 MB 直接拒绝（`PDF_TOO_LARGE`），没有配额回滚与分块解析                                                                                                                                                                                             |

**页码定位的两个已知限制：**

1. **旧文章没有 `pageOffsets`**：本次合并前导入的 PDF 文章未保存页边界，页码栏与 `P{n}` 徽标不显示，也没有 Dexie 迁移；需要重新导入同一 PDF 才能获得页码定位。
2. **页码按 pdfjs 文本层页序计数**：页码是拼接文本时的物理页序号（1 起），不解析 PDF `PageLabels`。若 PDF 使用封面/罗马数字页标签，或阅读器按页标签显示，扩展的「第 N 页」会与阅读器看到的页码不一致。

**跳页交互决策：** 暂停或未播放时输入页码只移动本地高亮并滚动到目标句，**不自动开始播放**；正在播放/加载时才以目标句为起点重启播放会话。理由与文案见 `docs/product/ux-boundaries.md` §D。

## 1. 目标与非目标

**一句话目标：**让极客玩家和论文重度读者把可提取文本的本地 PDF、EPUB 导入 Workbench，按页/章节定位分句并通过用户配置的 GPT-SoVITS 连续朗读、暂停与续播。[落点: `src/entrypoints/workbench/`；新增 PDF/EPUB 导入适配器]

**非目标（首发不做）：**

- 不做扫描件 PDF 的 OCR；无文本层时明确提示需可选择/复制的文本版 PDF。[落点: 新增 PDF adapter 的 unsupported 结果与 Workbench 错误提示]
- 不做 PDF 批注、手写、标注或原文编辑。[落点: Workbench 只读导入，不增加写回 PDF 流程]
- 不做 EPUB DRM 解密或绕过；检测到加密/受保护资源时终止导入并保留原文件。[落点: 新增 EPUB adapter 的 DRM 错误码]
- 不做文件云同步、账号体系、开发者遥测或自动抓取用户磁盘。[落点: IndexedDB 与 `chrome.storage.local` 现有本地存储边界]
- 不承诺复刻浏览器原生 PDF viewer 的页内高亮；PDF 播放定位以 Workbench 页码和句序为准。[落点: 新增 Workbench 文档阅读视图]

## 2. 用户故事与验收标准

| ID    | 用户故事                                                                                          | 可测验收标准                                                                                                                                                                                                                                    |
| ----- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| US-01 | 作为**极客玩家**，我想拖入一份本地文本型 PDF，以便不离开浏览器就试听论文。                        | 将 3 页含文本 PDF 拖入 Workbench；标题显示文件名；提取到的非空句子数大于 0；选择首句后 mock TTS 收到一次合成请求。[落点: Workbench PDF dropzone；待新增：`tests/unit/workbench/document-import.test.tsx`（该目录随 spec 一并新建，当前不存在）] |
| US-02 | 作为**论文重度读者**，我想知道当前朗读句来自哪一页，以便回看原文。                                | 每个 PDF segment 在 `sourceLocator.pageIndex` 保存 1 起页码；播放第 2 页首句时 UI 显示“第 2 页”；新导入 PDF 的 cacheKey 额外包含 `pageIndex`（见 §3.2）。[落点: `ArticleSegment.sourceLocator`；`page-offsets.ts`]                              |
| US-03 | 作为**极客玩家**，我想导入 EPUB 并按 spine 顺序朗读，以便不中断地听完整本书。                     | 对包含 3 个 spine item 的 fixture，segment 顺序严格等于 spine 顺序；章节末句结束后进入下一章首句。[落点: 新增 EPUB adapter 与 chapter scheduler]                                                                                                |
| US-04 | 作为**论文重度读者**，我想关闭 Workbench 后恢复上次句子，以便从上次位置继续。                     | 播放后关闭再打开同一 Article，恢复到最后持久化 ordinal / locator；允许的恢复误差不超过当前句，不回到更早章节。[落点: 现有 `src/core/playback/` 恢复链 + 文档 locator 持久化]                                                                    |
| US-05 | 作为**极客玩家**，我想重复导入相同文件时复用文本和音频缓存，以便减少解析与合成等待。              | 同一字节内容导入两次，复用稳定的 `articleId` 与相同文本/preset 的 cacheKey；文件名改变不导致 cacheKey 改变。[落点: Article 去重适配；现有 `src/core/cache/cache-key.ts`]                                                                        |
| US-06 | 作为**论文重度读者**，我想跳到章节或页码，以便快速找到指定段落。                                  | 输入有效页/选章节后当前 locator 落在目标范围；暂停时跳页只移动高亮、不自动播放；跳转不得重复创建相同文本的合成任务；不存在的页/章节给出可读提示。[落点: Workbench locator 导航与章节目录]                                                       |
| US-07 | 作为**极客玩家**，我想在无文本层或 DRM 文件上看到明确原因，以便改用可读文件而不是面对空白播放器。 | 固定 fixture 分别返回 `PDF_NO_TEXT_LAYER`、`EPUB_DRM_UNSUPPORTED`；UI 显示对应中文提示，播放按钮不可用。[落点: `src/utils/error-messages.ts` 新增错误映射]                                                                                      |
| US-08 | 作为**论文重度读者**，我想暂停后切到别的章节再继续，以便按自己的阅读节奏听书。                    | 暂停后选章节，恢复时播放所选章节首个 locator；旧章节的未完成合成不得覆盖当前播放会话。[落点: `src/core/playback/` 会话与文档导航集成]                                                                                                           |

## 3. 统一阅读模型

### 3.1 Source 到现有 Article 的映射

现有 `Article` 已有 `sourceType`、`sourceUrl`、`title`、`rawText`、`contentHash`、`segmenterVersion`、`extractionMeta`；`ArticleSegment` 已有 `ordinal`、`charStart/charEnd` 和可选 `sourceLocator`。`SourceLocator` 目前含可选 `paragraphIndex`、`textQuote`、`cssPath`（`src/types/article.ts:1-47`）。PDF/EPUB 只扩充来源类型和 locator 元数据，不更换 Article/segment 生命周期。[落点: `src/types/article.ts`]

| 字段                                        | 类型                                   | 来源                                                                  | 必填                                             | 对 `createCacheKey` 的影响                                        |
| ------------------------------------------- | -------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------- |
| `sourceType`                                | `"pdf" \| "epub"`（扩展 `SourceType`） | importer 格式判定                                                     | Article 必填；历史数据保留原三值，不新增必填字段 | 无；不传给现有三参函数                                            |
| `sourceUrl`                                 | `string?`                              | 网络 URL（如可取得）；本地文件使用内容身份，不伪造可访问 URL          | 否                                               | 无                                                                |
| `title` / `pageTitle`                       | `string` / `string?`                   | PDF metadata / EPUB package title；缺失时用文件名                     | `title` 必填                                     | 无                                                                |
| `contentHash`                               | `string`                               | 规范化提取全文的内容摘要                                              | 是                                               | 无；是内容身份，不是音频内容维度；本地文件去重需新增查询（见 D2） |
| `rawText`                                   | `string`                               | 按 PDF 页序或 EPUB spine 顺序连接后的原文                             | 是，可为空仅用于失败记录                         | 每段文本独立传入现有键算法                                        |
| `extractionMeta`                            | `Record<string, unknown>?`             | `{format, pageCount?, spineCount?, parserVersion?, fileFingerprint?}` | 否                                               | 无                                                                |
| `ArticleSegment.sourceLocator.pageIndex`    | `number?`，1-based 页码                | PDF 页序；直接作为 UI 页码                                            | 新导入且 `pageOffsets` 一致的 PDF segment 必填   | 有：作为可选第四参参与 `createCacheKey` 哈希（见 §3.2）           |
| `ArticleSegment.sourceLocator.chapterHref`  | `string?`                              | EPUB manifest/spine href                                              | EPUB segment 建议必填                            | 无                                                                |
| `ArticleSegment.sourceLocator.chapterIndex` | `number?`                              | EPUB spine 序号（0-based）                                            | EPUB segment 建议必填                            | 无                                                                |
| `ArticleSegment.charStart/charEnd`          | `number`                               | 拼接后 `rawText` 的半开区间                                           | 必填                                             | 无；保证可从原文回切                                              |
| `ArticleSegment.text`                       | `string`                               | 分句器切出的原文句                                                    | 必填                                             | 是：规范化后参与音频内容键                                        |
| `ordinal`                                   | `number`                               | 全文顺序序号，章节之间单调递增                                        | 必填                                             | 无                                                                |

**PDF 来源对象**：`PdfSource = { fileName, fileSize, fileFingerprint, pageCount, pages: [{ pageIndex, text, charStart, charEnd }] }`；一份文件对应一个 Article，每页文本按页序连接，页边界保留为 locator/元数据，不把文件路径当成 URL。[落点: 新增 `src/core/extraction/pdf/`]

**EPUB 来源对象**：`EpubSource = { fileName, fileFingerprint, title?, spine: [{ chapterIndex, href, title?, text, charStart, charEnd }] }`；一份书对应一个 Article，spine 顺序决定全文顺序，toc 只提供导航标题，不重排 spine。[落点: 新增 `src/core/extraction/epub/`]

### 3.2 缓存键策略与兼容

**页码参与缓存键（2026-12-09 合并后实际实现，取代原“不增加维度”决策）。**`createCacheKey` 增加可选第四参 `pageIndex`；PDF 分句传入 `sourceLocator.pageIndex`，同一文本在不同页得到不同 cacheKey。`sourceType`、`chapterHref`、`chapterIndex` 仍不进键。三参调用保持逐字符兼容，`CACHE_VERSION` 未升；代价是同一句跨页/跨文档不再复用音频，若后续要恢复跨页复用，需单独评估键算法与缓存失效。[落点: `src/core/cache/cache-key.ts`]

这样不会改 R1 点名的 5 个既有 spec 的三参契约：`cache-key.test.ts`、`lifecycle.test.ts`、`playback-controller.test.ts`、`article-service.test.ts`、`history-repository.test.ts`。页码维度由新增的 `tests/unit/cache/cache-key-page.test.ts` 锁定（不同页不同键；不传 `pageIndex` 时与 v4 基线逐字符一致）；Article 新字段保持可选，旧来源通过兼容函数映射。[落点: 上述 5 个测试不改现有断言，另加页码专用用例]

兼容策略：

1. `SourceType` 扩为 `page | selection | manual | pdf | epub`；`Article` 不新增必填字段，locator 的新键均可选。[落点: `src/types/article.ts`]
2. 旧记录 `sourceType` 已是必填三值，不需要补默认；兼容只处理新增可选 locator 字段的缺省读取。读取函数对缺失 `extractionMeta`/`pageIndex`/`chapterHref` 返回 undefined，不把新字段回填成假值。[落点: Article 读取适配层]
3. 消息边界将 `SOURCE_TYPES` 白名单同步扩展，避免合法文档被拒；R1 已确认当前白名单为 `src/messaging/validate.ts:14`，Workbench 还需将 state 类型扩为 `SourceType`（`src/entrypoints/workbench/App.tsx:26,48`）。[落点: `src/messaging/validate.ts`、`src/entrypoints/workbench/App.tsx`]
4. 不迁移音频缓存、不升 `CACHE_VERSION`：三参调用与旧键逐字符一致，新增 `pageIndex` 只影响新导入 PDF 的键，不会让既有缓存失效；若后续改音频输入规范，再单独评估版本递增与缓存失效。[落点: `src/core/cache/cache-key.ts`]

### 3.3 决策记录（实现前锁定）

**D1：一份文件一个 Article，ordinal 全文连续。**不按章/页建多个 Article。现有 `PlaybackController.start()` 每次都先停止旧会话再建新会话（`src/core/playback/playback-controller.ts:210-219`），跨 Article 无法自然续播；全文单 Article 是零控制器改动的路径。[落点: PDF/EPUB adapter 输出一个 Article]

**D2：本地文件去重新增按内容指纹查询，不伪造 `sourceUrl`。**现有去重只在 `sourceUrl` 存在时按 `[sourceUrl+contentHash]` 查询（`src/services/article-service.ts:14-17`）；本地文件没有真实 URL。首选在 `articles` 增加 `[sourceType+contentHash]` 或 `fileFingerprint` 索引并加 repository 查询，需升 Dexie schema 版本；不把 `local-file:<hash>` 塞进 `sourceUrl`，否则会经历史映射回填成可编辑来源。[落点: `src/storage/db.ts` 索引、`src/services/article-service.ts`；替代方案需在历史映射层过滤]

**D3：PDF 视觉换行在 adapter 内拼回段落。**现有分段器把单换行当段落分隔（`src/core/segmentation/segment-text.ts:22`），短片段又限定同 `paragraphIndex` 合并（`:84-99`）。PDF adapter 必须先把同一文本块的硬换行拼成段落再交给 `createSegments`；不改 `PARAGRAPH_SEPARATOR`，避免影响网页提取并被迫升 `SEGMENTER_VERSION`。[落点: 新增 PDF adapter 的行合并步骤]

**D4：导入文档默认只读。**Workbench 现有编辑正文路径会清空 `articleId`、`segments`、`tabId` 并把 `sourceType` 打回 `manual`（`src/entrypoints/workbench/App.tsx:224-230`），编辑 PDF/EPUB 会丢 page/chapter locator。首发只读；若允许编辑，必须重解析并重建 locator，不能沿用旧 segment。[落点: Workbench 文档模式]

**D5：PDF 高亮跳过 DOM 注入。**PDF 没有可注入的页面 DOM，但高亮载荷构造仍可执行；gateway 在无目标时跳过注入，播放与会话不受影响。[落点: `src/core/playback/highlight-target.ts` 与 gateway]

**D6：导入入口只放 Workbench。**CI 明确禁止生产 manifest 出现 `side_panel` 与 `options_page/options_ui`（`.github/workflows/ci.yml:64-65`），因此不新增 options 页承载 PDF/EPUB 导入。[落点: `src/entrypoints/workbench/`]

## 4. 三条主交互路径

### P1：本地 PDF 文件拖入 Workbench

1. 用户在扩展 Popup 打开 Workbench，进入“阅读”页；此时 Article 未创建。[落点: Workbench 阅读页增加文件导入区]
2. 用户把 `.pdf` 拖到 dropzone，或点击“选择 PDF”；UI 校验扩展名、大小和 MIME 提示，但以解析结果为准，不因 MIME 单独拒绝。[落点: Workbench 文件选择与 drop 处理]
3. adapter 按页提取文本，先把同一文本块的视觉硬换行拼回段落（D3），再产生 `PdfSource.pages`；无页文本时失败为 `PDF_NO_TEXT_LAYER`，解析器异常为可重试 `PDF_PARSE_FAILED`。[落点: 新增 PDF adapter 和错误映射]
4. 拼接页文本，保留 `pageIndex` 与每页半开字符区间；segmenter 产生全文单调 `ordinal` 和句子 `charStart/charEnd`。[落点: PDF adapter → 现有 segmentation 接口]
5. 建立映射：`pageIndex → ArticleSegment.sourceLocator → ordinal/char range → text → createCacheKey(provider,preset,text)`；同句跨页仍可共享缓存。[落点: PDF locator 与现有 `src/core/cache/cache-key.ts`]
6. Workbench 保存 Article/segments 后显示页码目录与句列表；播放首句时显示当前页码，失败展示错误而不留下伪 ready 文档。[落点: 文档持久化适配器、Workbench 视图]

失败分支：空白页保留页码但不生成 segment；全篇无文本提示“未检测到可提取文字，请导入带文本层的 PDF”；解析中断提示“PDF 读取失败，请重新选择文件”；存储配额失败保留原文件且不显示保存成功。[落点: 新增错误码与 `src/utils/error-messages.ts`]

### P2：网页内嵌 PDF（Chrome 原生 viewer）

1. 用户打开带 PDF 的网页，点击扩展图标进入 Workbench/提取动作；原生 viewer 页本身不是普通 DOM 正文。[落点: Popup / Workbench 增加 PDF viewer 识别与引导]
2. 若 Chrome 原生 viewer 无法提供源文件字节，扩展不对 `chrome-extension://` viewer 注入脚本；界面提示在 viewer 下载原 PDF，再拖入 Workbench。[落点: 现有 `src/entrypoints/reader.ts` 不新增 PDF viewer 注入]
3. 用户从 viewer 工具栏保存 PDF，再在 Workbench 选择该文件；由 P1 的 PDF adapter 解析，原网页 URL 仅作为可选来源说明，不作为文件身份。[落点: Workbench 复用 P1 文件导入入口]
4. adapter 为每页生成 `pageIndex` 与全文字符范围，句子保留 locator；建立 `pageIndex → segment → text → cacheKey`，cacheKey 不含 URL/页码。[落点: PDF adapter 与 Article locator]
5. 导入成功后 Workbench 展示文件名和页数；无法下载、受密码保护或解析失败时给出明确分支，不伪装成网页正文提取成功。[落点: 错误提示与导入状态]

失败分支：Chrome viewer 禁止下载/源文件不可访问时提示“请使用 PDF 查看器的下载按钮保存文件后导入”；密码 PDF 提示“暂不支持加密 PDF”；不请求额外 host/file 权限、不宣称可从 viewer 直接读字节。[落点: Workbench viewer 引导、PDF adapter]

### P3：EPUB 文件导入 + 章节续播

1. 用户打开 Workbench“阅读”页，拖入 `.epub` 或点“选择 EPUB”；界面显示解析阶段和书名。[落点: Workbench 文件导入区]
2. EPUB adapter 读取 package、manifest、spine 与 nav/toc；拒绝缺失/空 spine，按 spine 次序读取 XHTML 并清理标签。[落点: 新增 `src/core/extraction/epub/`]
3. 对每章文本记录 `chapterIndex`、`chapterHref`、章节标题、全文字符范围；将按章文本连接成一个 Article，跨章节 ordinal 连续递增。[落点: EPUB adapter 的文档模型]
4. 建立映射：`spine item → chapter locator → segment ordinal/char range → sentence text → createCacheKey(provider,preset,text)`；每章首句可单独导航，缓存键不含章节身份。[落点: EPUB locator、现有 cache key]
5. 播放过程中，当前章最后一个 segment `ended` 后调度下一章首个 segment；保存的播放 ordinal + locator 用于冷启动恢复。[落点: `src/core/playback/`、`src/entrypoints/offscreen/audio-player.ts`]
6. 用户重新打开同一本书时按内容身份去重并恢复进度；若 spine/内容变化，按新内容 hash 创建新版本，旧音频缓存按现有 LRU 规则管理。[落点: Article 去重适配与 `src/core/cache/eviction-policy.ts`]

失败分支：DRM/加密、损坏 ZIP、缺 spine、全部为空章节分别报具体错误；章节续播失败时保留上次持久化位置，允许从当前章重新开始。[落点: EPUB adapter 错误结果与 Workbench]

## 5. 文档状态机

本文状态指 UI 展示的主文档阶段；逐句预取属于内部任务，不额外表示成文档状态。一个 Article 始终只有一个主状态，避免“预取中”覆盖真实播放状态。[落点: 新增 document workflow 状态模块]

| 当前态         | 事件 / 条件                     | 下一态         | 合法性与动作                              |
| -------------- | ------------------------------- | -------------- | ----------------------------------------- |
| `imported`     | 用户确认导入                    | `extracting`   | 合法；开始解析，不写 ready 记录。         |
| `extracting`   | 至少一个有效 segment 且保存成功 | `ready`        | 合法；保存 Article、segment 与 locator。  |
| `extracting`   | 解析/校验/存储失败              | `failed`       | 合法；保留错误阶段和可重试动作。          |
| `ready`        | 用户按播放且首段无缓存          | `synthesizing` | 合法；只对当前 session/segment 合成。     |
| `ready`        | 首段缓存存在且开始播放          | `playing`      | 合法；不必经过 `synthesizing`。           |
| `synthesizing` | 音频可播放                      | `playing`      | 合法；当前会话仍匹配才播放。              |
| `synthesizing` | 用户暂停                        | `paused`       | 合法；取消/失效未完成加载，不丢当前位置。 |
| `synthesizing` | 合成失败                        | `failed`       | 合法；保留 segment 与可重试错误。         |
| `playing`      | 用户暂停                        | `paused`       | 合法；持久化当前 locator/ordinal。        |
| `playing`      | 当前句结束且下一句需合成        | `synthesizing` | 合法；同一播放会话连续推进。              |
| `playing`      | 全文最后一句结束                | `done`         | 合法；写完结状态。                        |
| `playing`      | 音频/会话错误                   | `failed`       | 合法；停止错误会话，不覆盖新会话。        |
| `paused`       | 恢复且音频已缓存                | `playing`      | 合法；从持久化位置恢复。                  |
| `paused`       | 恢复但需新合成                  | `synthesizing` | 合法；仍用当前 locator。                  |
| `paused`       | 用户结束文档                    | `done`         | 合法；显式结束可完成。                    |
| `failed`       | 用户重试解析                    | `extracting`   | 合法；从原文件重新解析。                  |
| `failed`       | 解析已完成，仅重试 TTS          | `ready`        | 合法；保留文档数据后重试。                |
| `done`         | 用户重新播放                    | `ready`        | 合法；明确新播放动作才重开。              |

非法转移（如 `imported → playing`、`extracting → done`）必须被 reducer 拒绝，不得静默写入 IndexedDB。[落点: 新增状态 reducer 与状态转移单测]

| 失败阶段/错误码                         | 用户可见原文                                       |
| --------------------------------------- | -------------------------------------------------- |
| PDF 无文本层 `PDF_NO_TEXT_LAYER`        | “未检测到可提取文字，请导入带文本层的 PDF。”       |
| PDF 加密 `PDF_ENCRYPTED`                | “暂不支持加密 PDF，请导入未加密的文件。”           |
| PDF 解析失败 `PDF_PARSE_FAILED`         | “PDF 读取失败；请重新选择文件，或确认文件未损坏。” |
| EPUB 无 spine `EPUB_NO_SPINE`           | “EPUB 没有可读取的章节目录，无法导入。”            |
| EPUB DRM `EPUB_DRM_UNSUPPORTED`         | “此 EPUB 受 DRM 保护，当前版本无法读取。”          |
| 存储不足 `DOCUMENT_STORAGE_QUOTA`       | “浏览器可用空间不足，文档未保存；清理缓存后重试。” |
| TTS 合成失败 `SYNTHESIS_FAILED`         | “当前句合成失败；检查 TTS 服务后可重试。”          |
| 播放会话失效 `PLAYBACK_SESSION_EXPIRED` | “播放已中断，已保留最近进度；点击继续朗读。”       |

[落点: `src/utils/error-messages.ts` 与 Workbench 状态提示]

## 6. 异常边界与验收断言

下表是首发阻塞用例；每条测试必须断言数据行为和 UI/错误，不只断言“没有 throw”。[落点: 新增 `tests/unit/extraction/`、`tests/unit/workbench/` 与 `tests/unit/playback/`]

| #   | 触发条件                          | 系统行为                                                                     | 用户看到什么                           | 测试断言                                                                                     |
| --- | --------------------------------- | ---------------------------------------------------------------------------- | -------------------------------------- | -------------------------------------------------------------------------------------------- |
| 1   | 扫描版 PDF 无文本层               | `PDF_NO_TEXT_LAYER`，不创建 ready Article                                    | “未检测到可提取文字……”                 | error code 命中；segments=0；保存未成功态。                                                  |
| 2   | PDF 文本层乱序/双栏错乱           | 按页内文字块顺序输出；不能保证学术双栏阅读顺序时标记提取可疑                 | 页面显示“文本顺序可能与版面不同”提示   | 固定双栏 fixture 顺序稳定；提示不丢失。                                                      |
| 3   | 公式、图表与正文混排              | 保留可抽取文本；对空图表不虚构说明                                           | 播放可读文字，图形内容不朗读           | fixture 文本只含解析出的 text item；无 `undefined`。                                         |
| 4   | 页码跳转到已听过的重复句          | 重用 cacheKey，不并发重复合成；locator 更新到当前页                          | 当前页码变化，音频可复用               | 相同文本/preset 两页 key 相同；合成调用一次。                                                |
| 5   | 超过 300 页 PDF                   | 分页/分块处理，限制并发；存储 quota 失败时回滚未完成 Article                 | 显示解析进度；不足时显示空间错误       | 301 页 fixture 峰值在设定并发上限内；quota mock 后无半成品 ready 记录。                      |
| 6   | 加密 PDF 需要密码                 | 本版不解密；以 `PDF_ENCRYPTED` 结束                                          | “暂不支持加密 PDF……”                   | 不弹无意义重试循环；不生成空 Article。                                                       |
| 7   | PDF 内嵌字体缺字/乱码             | 尽量保留提取结果；可读字符不足则报文本质量问题                               | 提示检查原文件，不合成纯替代字符       | replacement char 比例超阈值时错误/告警码确定；阈值可配置测试。                               |
| 8   | EPUB 无 spine 或 spine 为空       | 拒绝创建可播放 Article                                                       | “EPUB 没有可读取的章节目录……”          | `EPUB_NO_SPINE`；章节数和 segments 均为 0。                                                  |
| 9   | 单章文本远超常规长度              | 流式/分块分句，不把整章当单句；遵守现有分段长度限制                          | 显示章节名与解析进度                   | 所有 segment 符合 `MAX_SEGMENT_LENGTH`（当前 180，`src/core/segmentation/constants.ts:3`）。 |
| 10  | 图片型 EPUB 无正文文本            | 不做 OCR；报告无可提取章节文本                                               | “此 EPUB 未检测到可朗读文字。”         | 图片 fixture 不生成 OCR 字符或伪 segment。                                                   |
| 11  | 脚注/尾注链接混入正文             | 锚点/回链可清洗；脚注按文档顺序作为脚注文本或排除，选择需在 adapter 契约固定 | 不连续重复朗读脚注回链                 | 有脚注 fixture 的输出顺序确定，链接 URL 不被当正文读出。                                     |
| 12  | EPUB 含 DRM 加密资源              | 不尝试解密/绕过，报告 DRM unsupported                                        | “此 EPUB 受 DRM 保护……”                | `EPUB_DRM_UNSUPPORTED`；不读取受保护明文、不保存半成品。                                     |
| 13  | 同一文件二次导入                  | 内容指纹命中时复用 Article 和音频缓存                                        | 显示“已导入，继续阅读”                 | Article ID 不变；同文同 preset cacheKey 不变。                                               |
| 14  | 文件改名但字节未变                | 文件名更新为显示元数据或保留已有标题；内容身份不变                           | 显示当前选择的名称或已有书名           | `fileFingerprint/contentHash` 不依赖 basename；Article 去重命中。                            |
| 15  | 跨设备打开同一用户的本地文件      | 不宣称同步；另一设备需重新导入，缓存/进度仅本机                              | 新设备显示导入入口，不显示虚假云端进度 | 无 `storage.sync` 写入；导入前另一 profile 无 Article。                                      |
| 16  | 播放中关闭标签页/Workbench        | Offscreen 会话按现有机制运行或停止；重开后恢复到持久化位置                   | 页面重开可见真实状态，不显示幽灵播放   | 关闭后重新打开，session/ordinal 与实际 offscreen 状态一致。                                  |
| 17  | Service Worker 回收后恢复         | 依赖 `chrome.storage.session` 恢复并接管现有 Offscreen 会话                  | 显示当前句/章节而非从头播放            | 强制 SW 重启 E2E 后 session ID 不变、ordinal 不倒退。                                        |
| 18  | EPUB 切章后章节目录与进度条不同步 | 以全文连续 ordinal 为主；章节进度由当前 chapter locator 派生                 | 章节高亮与总进度互相一致               | 切章后 total ordinal 单调；章内 index 与 locator 对应。                                      |

## 7. 本地指标与验收

仅存本机聚合计数/耗时，不上传、不含正文、文件名、路径、书名或原始 locator；用户可清除统计。指标定义须固定分母和失败口径。[落点: 新增本地 `documentMetrics` 记录；设置页清除入口]

| 指标            | 定义                                                         | 首发验收门槛                                                 |
| --------------- | ------------------------------------------------------------ | ------------------------------------------------------------ |
| 首句出声耗时    | 用户点播放至首个 `playing` 的毫秒差；缓存命中/冷合成分开分桶 | 记录成功/失败样本；空样本不报告为 0 ms。                     |
| PDF 提取成功率  | 完成解析且至少一个 segment 的 PDF 导入次数 / PDF 导入总次数  | 按文本层、解析失败、用户取消分项；不存文档内容。             |
| EPUB 提取成功率 | 至少一个可读 spine segment 的导入数 / EPUB 导入总数          | DRM、无 spine、图片型单列失败原因。                          |
| 音频缓存命中率  | 播放请求命中已有音频的次数 / 所有可播放句请求次数            | 与现有轻量 `audioCacheMeta` 统计分开验证，不加载 Blob 统计。 |
| 续播恢复成功率  | 恢复到持久化 ordinal/locator 的成功会话 / 应恢复会话总数     | 关闭页、SW 冷启动、章节切换分别记录本机计数。                |

## 8. 测试计划

R1 基线为 **29 文件 / 156 用例**，`pnpm compile`、`pnpm lint`、`pnpm format:check` 已在 R1 通过（`docs/product/test-baseline.md:9-10`）。下列是新增计划，不计入现有基线，也不表示已经实现。[落点: 下表全路径]

| 新增 spec 全路径                                          | 覆盖点                  | 关键断言                                           |
| --------------------------------------------------------- | ----------------------- | -------------------------------------------------- |
| `tests/unit/extraction/pdf-extract.test.ts`               | 页序、文本层、加密/空页 | 页 locator 对应页边界；扫描版返回明确错误。        |
| `tests/unit/extraction/epub-extract.test.ts`              | package/spine/nav 清洗  | 输出严格 spine 顺序；无 spine/DRM 明确失败。       |
| `tests/unit/segmentation/pdf-linebreak.test.ts`           | PDF 视觉硬换行          | 不把每行切成碎片；`charStart/charEnd` 可回切原文。 |
| `tests/unit/storage/article-document.test.ts`             | 文档身份、重导入        | 同内容同 Article；改名不改变内容指纹。             |
| `tests/unit/messaging/article-input-source-types.test.ts` | 消息白名单              | `pdf`、`epub` 接受；未知值拒绝。                   |
| `tests/unit/playback/chapter-transition.test.ts`          | 章节连续播放/恢复       | 一章结束后进入下一章首句；会话不被旧请求覆盖。     |
| `tests/unit/cache/page-independence.test.ts`              | cacheKey 不含 locator   | 跨页/跨书相同句和 preset 得到相同键。              |
| `tests/unit/playback/highlight-pdf.test.ts`               | 非 DOM 页面 locator     | PDF locator 可导航；无 DOM highlight 不阻断播放。  |
| 待新增：`tests/unit/workbench/document-import.test.tsx`   | 文件入口与错误提示      | `.pdf` / `.epub` 路由到 adapter；错误映射可见。    |
| `tests/unit/playback/document-state.test.ts`              | 状态机与非法转移        | 合法转移可达；非法转移不写入状态。                 |
| `tests/unit/storage/document-migration.test.ts`           | 旧记录兼容              | 旧 Article 可 normalize；无必填新字段崩溃。        |

五个需要**追加兼容用例而不是改原有断言**的现有 spec：

1. `tests/unit/cache/cache-key.test.ts`：保留三参调用，追加同文本跨 locator 同键断言。[落点: 追加兼容用例]
2. `tests/unit/cache/lifecycle.test.ts`：旧 `manual` Article 与新可选 metadata 同时通过。[落点: 追加兼容用例]
3. `tests/unit/playback/playback-controller.test.ts`：不改变既有 ordinal/session 断言，追加一个文档章节边界用例。[落点: 追加兼容用例]
4. `tests/unit/storage/article-service.test.ts`：保留 `[sourceUrl+contentHash]` 既有语义，追加本地文件内容指纹去重用例。[落点: 追加兼容用例]
5. `tests/unit/storage/history-repository.test.ts`：旧 Article 字面量继续可构造，追加 locator 缺省读取用例。[落点: 追加兼容用例]

**阻塞验收顺序：**先 adapter + sourceType/消息校验 + Article 兼容，再跑新增单测；接着 `pnpm compile`（R1 已指出 `App.tsx:48` 类型收窄风险），然后 `pnpm test`、`pnpm lint`、`pnpm format:check`；最后用 Chromium E2E 覆盖文件导入、播放、章节续播、SW 冷启动。未完成真实 PDF/EPUB parser 集成前，不宣称 E2E 通过。[落点: `docs/testing-and-release.md` 的实现后验收清单]
