# 产品路线图（R2）

> 基线：GPT-SoVITS Reader 0.1.1；目标用户为现有 GPT-SoVITS 玩家与论文阅读者。
>
> 首发优先级：PDF/EPUB 阅读。破圈与泛用户优化安排在 v0.5.0 之后。
>
> 协议边界：保留 MIT；代码预留 Freemium 能力边界，本路线图不实现收费、账号或业务后端。
>
> 估算说明：RICE 与工期是排期假设，不是用户行为实测；实际版本以验收证据为准。

## 1. 价值闭环与当前断裂点

**价值闭环：** 把用户正在读的技术内容变成可定位、可连续、可复听的本地语音阅读体验，并让音频、进度与声音配置在下一次打开时仍可复用。

当前闭环断在三个工程边界：

1. **输入内容不完整。** 当前正文入口围绕网页正文提取；PDF/EPUB 尚未接入，无法覆盖论文党常用的文档阅读。现有提取链从 `tab-reading-service` 进入，文章由 `article-service` 创建（R1 §4.2，`docs/product/tech-boundaries.md:274-275`）。
2. **恢复状态可能与真实播放器脱节。** SW 冷启动恢复会话后直接 `run()`；该恢复路径没有先确保 Offscreen 文档存在。文档停播约 30 秒后可能被回收，恢复首句消息无人接收，UI 与声音状态不一致（R1 §1.4，`docs/product/tech-boundaries.md:91-97`）。
3. **复用与个性化只到单角色、软缓存。** 目前只有一个 active voice preset；512 MiB 清理只在合成成功后触发，节流 15 秒且淘汰失败不提示用户（R1 §3.1、§4.1，`docs/product/tech-boundaries.md:205-217,254-270`）。

## 2. 版本序列

### v0.2.0 — 论文输入与可靠恢复

| 必须交付                                                                                                                                                                                 | 工程落点                                                                                                                                                                                                      | 对应文档/章节                     |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| PDF 文件导入、文本抽取、页码/段落定位；抽取结果进入现有文章与分句链，不另建播放链。                                                                                                      | [落点: `src/core/extraction/pdf/`、`src/services/article-service.ts`、`src/types/article.ts`、`src/messaging/validate.ts`、`src/entrypoints/workbench/`]                                                      | `prd-pdf-epub.md` §3.1、§4 P1、§8 |
| EPUB 打开、章节导航、章节文本抽取；保留章节顺序与来源定位。                                                                                                                              | [落点: `src/core/extraction/epub/`、`src/entrypoints/workbench/`、`src/types/article.ts`、`src/messaging/validate.ts`]                                                                                        | `prd-pdf-epub.md` §3.1、§4 P3、§8 |
| Chrome 最低版本从 150 降至 **119**，使用 `runtime.getContexts()` 探测 Offscreen；打包断言与单测同步。119 下限由 PDF.js `6.5.438` 的 `Promise.withResolvers` 基线决定，116 不再作为目标。 | [落点: `src/services/offscreen-service.ts`、`wxt.config.ts`、`scripts/verify-package.mjs`、`.github/workflows/ci.yml`、`tests/unit/services/offscreen-service.test.ts`、`tests/real-tts/release-zip.spec.ts`] | `ux-boundaries.md` A1、A3         |
| 冷启动续播的 `run()` 在 `offscreen/play` 前静默确保 Offscreen；创建失败时不发布 `playing`，展示“点击继续”重试入口。                                                                      | [落点: `src/core/playback/playback-controller.ts`、`src/components/player/PlaybackStatus.tsx`、`src/components/floating/FloatingReadingPanel.tsx`]                                                            | `ux-boundaries.md` A2             |
| 版本号事实源改为 `package.json`，发布包与 CI 对 manifest、zip、版本门槛作一致性断言；同步过时文案。                                                                                      | [落点: `package.json`、`wxt.config.ts`、`scripts/verify-package.mjs`、`.github/workflows/ci.yml`、`tests/real-tts/release-zip.spec.ts`、`README.md`、`docs/`]                                                 | 待补（v0.2 设计轮）               |

**明确不做：** 不做云端文件上传、账号同步、PDF 注释编辑、复杂版面 OCR、DRM 解密或收费。PDF/EPUB 的解析依赖须单独评估包体积、许可证与扩展包验收；不因首版输入扩展而改动播放协议。

**数据契约前提：** 当前 `SourceType` 只有 `page`、`selection`、`manual`（`src/types/article.ts:1`），消息校验白名单同样只有这三项（`src/messaging/validate.ts:14`），工作台与网页提取入口也把来源类型写死（`src/entrypoints/workbench/App.tsx:26`、`src/services/tab-reading-service.ts:6`）。v0.2 必须为本地文档增加来源类型与章节/页码定位字段，并同步 `validate.ts` 与来源入口；否则新文档会在 `article/create` 校验阶段被拒，表现为“保存失败”而不是导入成功。

**验收口径：**

- 一份含可抽取文本的 PDF 与一份多章节 EPUB 均能导入；章节/页内容可预览、编辑、分句、朗读，刷新工作台后文章仍可打开。
- Chrome 119、120、150 三个版本均能完成 Offscreen 创建、试听和文章播放；Chrome 119 上 SW 冷启动恢复时首句成功出声，或者出现明确的继续提示，不能静默显示“播放中”。不安排 Chrome 116 测试；低于 119 由安装阶段拒绝。
- `pnpm compile`、`pnpm test`、`pnpm lint`、`pnpm format:check`、`pnpm build`、`pnpm zip` 通过；发布包检查 manifest 版本与 package 版本一致，最低版本为 119。

> 版本事实：0.1.1 的运行时与 manifest 目前仍是 Chrome 150；上表是 v0.2.0 的目标口径，不代表代码已支持 119。

### v0.3.0 — 声音选择与缓存可控

| 必须交付                                                                                                                                                                                                                                                                                                           | 工程落点                                                                                                                                                                                                                         | 对应文档/章节             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| 支持文章级多角色分配；切换边界可预览，历史分句不因改角色而错用旧音频。                                                                                                                                                                                                                                             | [落点: `src/types/article.ts`、`src/core/playback/playback-controller.ts`、`src/core/cache/cache-key.ts`、`src/messaging/protocol.ts`、`src/entrypoints/workbench/`]                                                             | 待补（v0.3 设计轮）       |
| 缓存面板展示文档、占用、最后使用，支持全量清理。文档维度用 `audioCacheMeta` + `synthesisJobs`（含 `articleId`/`segmentId`/`cacheKey`）聚合，不新增 `articleCacheRefs` 表；音色维度因现有两张表都无 preset 关联，标为决策待定，面板不承诺音色分组。**按文档单独清理不在 v0.3 范围**（无对应任务），列为 v0.4 待补。 | [落点: `src/core/cache/audio-cache.ts`、`src/core/cache/eviction-policy.ts`、`src/storage/repositories/`、`src/entrypoints/workbench/`]（不涉及 `src/storage/db.ts` 与 `migrations/index.ts`：v0.3 缓存面板不加表、不升 schema） | `ux-boundaries.md` B2、B3 |
| 采用预淘汰水位（初始 85%）并暴露清理失败状态；清理仍保护正在播放的键，操作可重试。                                                                                                                                                                                                                                 | [落点: `src/services/synthesis-service.ts`、`src/core/cache/eviction-policy.ts`、`src/messaging/protocol.ts`]                                                                                                                    | `ux-boundaries.md` B1、B3 |
| 预取提前到首句合成成功之后（T-24），并记录首句合成/播放耗时（T-25）；不改变实际朗读顺序。**独立的“首句与后续句调度优先级分离”不在 v0.3 范围**（`synthesis-scheduler` 无对应任务），列为 v0.4 待补。                                                                                                                | [落点: `src/core/playback/playback-controller.ts`、`src/utils/logger.ts`]                                                                                                                                                        | `ux-boundaries.md` C1、C2 |

**明确不做：** 不提供跨段落自动配音时间线、按人物识别角色、远程缓存同步或用户自定义淘汰脚本；缓存水位不承诺突破浏览器 IndexedDB 配额。

**验收口径：**

- 一篇文章可为段落指定两个不同预设；合成缓存键与预设指纹匹配，切换后旧音频不会冒充新角色。
- 达到 85% 水位后触发清理；清理结果、失败与被保护键均可在 UI 看见；清理失败不伪报容量已下降。
- 缓存用量页面展示文档/字节数/最后使用时间；全量清理后相关 Blob 与元数据一致删除，正在播放的键被保护并说明。音色分组在 schema 补上 preset 关联前不承诺；按文档单独清理不在 v0.3 验收项内。
- 冷缓存下首句先于后文进入播放；读序严格不变，播放、暂停、停止竞态回归测试通过。

### v0.4.0 — 扩展 Provider 边界与本地极客工作流

| 必须交付                                                                                                                       | 工程落点                                                                                                                                                                     | 对应文档/章节             |
| ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| 以 Provider capabilities 表达 voices、reference audio、weights、speed 等支持项，避免界面把所有后端假设为 GPT-SoVITS。          | [落点: `src/types/provider.ts`、`src/providers/registry.ts`、`src/messaging/validate.ts`、`src/components/provider/OptionsPanel.tsx`]                                        | 待补（v0.4 设计轮）       |
| 接入一个可端到端验收的第二 Provider；优先选现有 WAV 输出与 HTTP 适配边界可满足的服务。                                         | [落点: `src/providers/`、`src/types/provider.ts`、`src/providers/registry.ts`、`src/components/provider/OptionsPanel.tsx`]                                                   | 待补（v0.4 设计轮）       |
| 将连接测试、声音目录和错误状态纳入统一 Provider 契约；不支持的能力显式禁用并说明原因。                                         | [落点: `src/providers/registry.ts`、`src/services/voice-test-service.ts`、`src/utils/error-messages.ts`、`src/components/provider/`]                                         | 待补（v0.4 设计轮）       |
| 在设置模型中保留收费能力的扩展位（feature capability / entitlement adapter 接口），运行时默认关闭且无账号、计费或远端校验。    | [落点: `src/types/provider.ts`、`src/types/settings.ts`、`src/services/settings-service.ts`]                                                                                 | 待补（v0.4 设计轮）       |
| 缓存面板支持按文档单独清除与孤儿缓存清理（v0.3 只做按文档展示与全量清理）。                                                    | [落点: `src/core/cache/audio-cache.ts`、`src/storage/repositories/segment-repository.ts`、`src/entrypoints/workbench/`]                                                      | `ux-boundaries.md` B2、B3 |
| 首句与后续句的调度优先级分离：调度器优先当前 `ordinal` 的待播短句，不改变朗读顺序（v0.3 只做 T-24 预取提前与 T-25 耗时埋点）。 | [落点: `src/core/queue/synthesis-scheduler.ts`、`src/core/playback/playback-controller.ts`、`src/core/segmentation/segment-text.ts`]                                         | `ux-boundaries.md` C1、C2 |
| 播放会话建立时读取并快照 Provider / VoicePreset / 播放设置，避免控制器与 `synthesizeSegment()` 重复取 active configuration。   | [落点: `src/core/playback/playback-controller.ts`、`src/services/synthesis-service.ts`、`src/storage/repositories/preset-repository.ts`、`src/services/settings-service.ts`] | `ux-boundaries.md` C1     |

**明确不做：** 不实现付费墙、订阅、账号系统或遥测；不以空置的 GPT-SoVITS 参数伪装第二 Provider 能力；不上线没有真实服务端支持的权重切换或参考音频上传。协议维持 MIT。

**验收口径：**

- 至少一个第二 Provider 完成真实连接测试、WAV 合成、缓存命中、取消/超时错误路径；适配器差异由 capabilities 显示。
- 不适用的 GPT-SoVITS 参数不会被发送、不要求用户填写，也不会被错误地判定为已支持。
- Freemium 扩展位默认关闭，不增加账号请求、网络请求、埋点或收费依赖；MIT 许可文件继续随发布包提供。

### v0.5.0 — 可配置提取与可发现性

| 必须交付                                                                                            | 工程落点                                                                                                     | 对应文档/章节       |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------- |
| 提供站点自定义提取规则的最小模型：域名、正文选择器、排除选择器、启用开关；规则在本地保存。          | [落点: `src/core/extraction/`、`src/storage/db.ts`、`src/storage/migrations/`、`src/entrypoints/workbench/`] | 待补（v0.5 设计轮） |
| 规则执行失败时回退现有 Readability 清洗，不覆盖用户页面、不把任意脚本作为规则执行。                 | [落点: `src/core/extraction/`、`src/entrypoints/reader.ts`、`src/services/tab-reading-service.ts`]           | 待补（v0.5 设计轮） |
| 整理上架资料：权限说明、截图、商店介绍、隐私说明和发布包复核；商店审核不作为代码可用性的替代。      | [落点: `docs/testing-and-release.md`、`docs/product/`、`scripts/verify-package.mjs`]                         | 待补（v0.5 设计轮） |
| 建立 i18n 基础目录与首批用户可见字符串抽取，保留中文为默认语言；先覆盖 Popup、Workbench、错误摘要。 | [落点: `src/entrypoints/`、`src/components/`、`src/utils/error-messages.ts`、`public/_locales/`]             | 待补（v0.5 设计轮） |

**明确不做：** v0.5.0 之前不为破圈目标牺牲极客用户的本地优先体验；不执行第三方脚本规则、不采集网页正文、不承诺商店审核时长。

**验收口径：**

- 自定义规则只作用于匹配域名；规则错误、空结果与跨域 URL 均有可测回退行为。
- 商店提交包通过本地包校验；权限用途、隐私声明、截图与实际 manifest 一致。
- 默认中文界面无遗漏 key；至少一个额外 locale 可完整覆盖首批范围，缺少翻译时回退中文。

### v1.0.0 — 可维护的本地阅读器

| 必须交付                                                                                      | 工程落点                                                                                                        | 对应文档/章节       |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------- |
| 固化文档导入、网页提取、分句编辑、播放恢复、声音选择和缓存管理的契约；迁移可重复且可回滚。    | [落点: `src/storage/migrations/`、`src/messaging/protocol.ts`、`docs/architecture.md`]                          | 待补（v1.0 设计轮） |
| 对 Chrome 119+ 做版本矩阵回归，重点覆盖 SW/Offscreen 生命周期、权限请求、缓存损坏与更新迁移。 | [落点: `tests/e2e/`、`tests/unit/`、`docs/manual-acceptance.md`]                                                | 待补（v1.0 设计轮） |
| 发布流程由版本事实源驱动，生成可复核的 zip 与校验和；文档中不再存在矛盾版本号。               | [落点: `package.json`、`scripts/verify-package.mjs`、`.github/workflows/ci.yml`、`docs/testing-and-release.md`] | 待补（v1.0 设计轮） |
| 发布 MIT 许可与第三方声明；Freemium 能力边界仍只作为内部扩展点，不开启商业化流程。            | [落点: `LICENSE`、`scripts/verify-package.mjs`、`src/types/provider.ts`]                                        | 待补（v1.0 设计轮） |

**明确不做：** 不承诺永不变更的 API、云端同步、内置 TTS 模型、强制账号、收费或无遥测以外的商业服务；不把 v1.0 定义成“所有规划能力完成”。

**验收口径：**

- 发布清单中的每个检查均有 CI 或人工验收结果；扩展升级后文章、音频元数据、配置和播放状态符合迁移契约。
- 119、120、150 版本矩阵中，网页、PDF、EPUB 输入和 Offscreen 冷启动恢复均无静默失败。
- 许可、隐私说明、最低版本、包内 manifest 与 README 的版本信息一致。

## 3. RICE 候选排序

**公式：** RICE = Reach × Impact × Confidence ÷ Effort。分数仅用于候选项相对排序，保留两位小数；不等同于用户数、收入或工期承诺。

- **Reach（1–5）**：估算未来一个发布周期内受该功能影响的当前目标用户比例；1 约为小众工作流，5 约为大多数目标用户都会碰到。没有产品遥测，不能伪装成实测人数。
- **Impact（1–3）**：1 为便利改善，2 为明显减少阻碍，3 为解锁关键阅读闭环或避免播放失败。
- **Confidence（0–1）**：基于现有代码证据、依赖可用性和范围清晰度；有上游阻塞就下调，纯新增产品假设不取满分。
- **Effort**：粗估工程人日，含实现与针对性回归，不含商店排队等待；PDF/EPUB 的解析库兼容、包体积与复杂版面是估算误差来源。

| 功能                                                                                                                                             | Reach | Impact | Confidence | Effort(人日) | RICE 分 | 排序 |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ----: | -----: | ---------: | -----------: | ------: | ---: |
| PDF 阅读 [落点: `src/core/extraction/pdf/`、`src/services/article-service.ts`、`src/types/article.ts`、`src/entrypoints/workbench/`]             |     5 |      3 |       0.85 |            5 |    2.55 |    1 |
| EPUB 阅读 [落点: `src/core/extraction/epub/`、`src/types/article.ts`、`src/messaging/validate.ts`、`src/entrypoints/workbench/`]                 |     5 |      3 |       0.80 |            5 |    2.40 |    2 |
| Chrome 119 降级与 Offscreen 探测 [落点: `src/services/offscreen-service.ts`、`wxt.config.ts`、`scripts/verify-package.mjs`]                      |     5 |      2 |       0.90 |            5 |    1.80 |    3 |
| 缓存治理与可见清理结果 [落点: `src/core/cache/eviction-policy.ts`、`src/core/cache/audio-cache.ts`、`src/entrypoints/workbench/`]                |     4 |      2 |       0.80 |            4 |    1.60 |    4 |
| 首句延迟优化 [落点: `src/core/playback/playback-controller.ts`、`src/core/queue/synthesis-scheduler.ts`、`src/services/offscreen-service.ts`]    |     5 |      2 |       0.70 |            5 |    1.40 |    5 |
| 上架 Chrome Web Store [落点: `docs/testing-and-release.md`、`scripts/verify-package.mjs`、`docs/product/`]                                       |     4 |      2 |       0.70 |            5 |    1.12 |    6 |
| 多角色切换 [落点: `src/types/article.ts`、`src/core/playback/playback-controller.ts`、`src/entrypoints/workbench/`]                              |     3 |      2 |       0.65 |            5 |    0.78 |    7 |
| 第二 TTS Provider [落点: `src/types/provider.ts`、`src/providers/registry.ts`、`src/providers/`]                                                 |     2 |      2 |       0.53 |            3 |    0.71 |    8 |
| 站点自定义提取规则 [落点: `src/core/extraction/`、`src/storage/db.ts`、`src/storage/migrations/`]                                                |     2 |      2 |       0.55 |            6 |    0.37 |    9 |
| 参考音频上传 [落点: `src/storage/repositories/`、`src/components/provider/OptionsPanel.tsx`、`src/providers/gpt-sovits/`]                        |     2 |      2 |       0.45 |            5 |    0.36 |   10 |
| i18n [落点: `public/_locales/`、`src/entrypoints/`、`src/components/`]                                                                           |     2 |      1 |       0.55 |            4 |    0.28 |   11 |
| 模型权重自动切换 [落点: `src/providers/gpt-sovits/weight-controller.ts`、`src/core/playback/playback-controller.ts`、`src/components/provider/`] |     2 |      1 |       0.30 |            6 |    0.10 |   12 |

**Confidence 逐项依据：** PDF 0.85——现有 Article/分句/播放链路可复用，主要未知是 PDF.js worker、包体积与复杂版面；EPUB 0.80——同样可复用文章链路，但 ZIP/目录导航解析尚无 Spike；Chrome 119 0.90——运行时仅三处探测且调用签名不变，剩余不确定性是 Chrome 119 真机回归；缓存治理 0.80——轻量统计与 LRU 已有，文档—缓存关联需新增 schema；首句延迟 0.70——重复配置读取已观察到，但本地合成耗时随机器和 Fabric 负载变化；CWS 0.70——发布包校验已存在，商店材料与审核结果未知；多角色 0.65——缓存键已有音色指纹，文章级选择与切换边界未实现；第二 Provider 0.53——R1 的 HTTP/WAV 方案估算 2–3 人日，但 VoicePreset/API Profile 数据契约仍偏 GPT-SoVITS；站点规则 0.55——现有 Readability 可复用，站点差异与规则维护成本未采样；参考音频 0.45——现有引用字段不等于上传能力，Fabric 侧管理契约未开放；i18n 0.55——仓库已有 zh_CN/en locale 目录，React 文案覆盖面尚未盘点；权重自动切换 0.30——扩展字段存在但 Fabric 当前拒绝，受上游阻塞。

**排序解释：** PDF/EPUB 是锁定的首发优先级，排在兼容性和治理项前；Chrome 119 影响范围广，但主要是平台适配，Impact 取 2。参考音频上传与权重切换因 Fabric 当前接口限制而降置信度。RICE 是相对顺序，不是用户数或承诺工期。

## 4. 工期砍半时的 MoSCoW

v0.2.0 缩为约半程时，只保留以下三个 **Must**：

1. **Must：PDF/EPUB 最小可读闭环。** 文件导入、文本抽取、预览、分句并进入既有播放；复杂排版和注释功能延后。[落点: `src/core/extraction/`、`src/services/article-service.ts`、`src/types/article.ts`、`src/messaging/validate.ts`、`src/entrypoints/workbench/`]
2. **Must：Chrome 119+ 与 Offscreen 探测替换。** 更新 `getContexts()` 调用、最低版本与发布断言，避免 119–149 用户安装后遇到 `hasDocument` 缺失。[落点: `src/services/offscreen-service.ts`、`wxt.config.ts`、`scripts/verify-package.mjs`、`tests/unit/services/offscreen-service.test.ts`]
3. **Must：恢复播放先确保 Offscreen。** 冷启动时先静默恢复文档；失败显示“点击继续”而非假播放，并以真实 Offscreen 应答作为 `playing` 成功信号。[落点: `src/core/playback/playback-controller.ts`、`src/services/offscreen-service.ts`、`src/components/player/PlaybackStatus.tsx`、`tests/e2e/cold-start.spec.ts`]

**Should：** PDF/EPUB 定位信息精细化 [落点: `src/core/extraction/`、`src/types/article.ts`]；兼容矩阵的额外 Chrome 版本 [落点: `tests/e2e/`、`docs/manual-acceptance.md`]；缓存清理失败可见反馈 [落点: `src/core/cache/eviction-policy.ts`、`src/entrypoints/workbench/`]。

**Could：** 文档批量导入与目录搜索 [落点: `src/entrypoints/workbench/`、`src/core/extraction/`]；额外诊断信息 [落点: `src/components/player/PlaybackStatus.tsx`、`docs/testing-and-release.md`]。

**Won't（本版）：** 商业化、云同步、非 WAV 转码、权重自动切换、参考音频上传。

## 5. 依赖与风险

| 依赖/风险                                               | 阻塞级别             | 受影响项               | 处置与退出条件                                                                                                                                    |
| ------------------------------------------------------- | -------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| PDF.js 包体积、worker 打包方式、许可证与 MV3 资源路径   | 高（v0.2 输入闭环）  | PDF 导入               | 先做离线解析 Spike；记录压缩包增量、worker 加载与文本抽取测试。若体积不可接受，评估拆包/按需加载，不把在线解析服务作为默认回退。                  |
| EPUB 解析器对 ZIP、章节导航、脚本内容的处理             | 中                   | EPUB 导入              | 限制为本地文件、纯文本抽取与安全渲染；先用样本测试目录顺序与章节链接，选库前核对许可证。                                                          |
| GPT-SoVITS 上游对权重切换的支持                         | 高（阻塞权重功能）   | 模型权重自动切换       | 当前权重字段会被拒绝，Fabric 请求不含权重；只有上游提供可用接口并完成真实端到端验证，才进入排期（R1 `docs/product/tech-boundaries.md:219-235`）。 |
| GPT-SoVITS 上游对参考音频上传/传输的支持                | 高（阻塞上传功能）   | 参考音频上传           | 现有 Profile 只接受角色或服务端路径；前端 UI 不构成端到端能力（R1 `docs/product/tech-boundaries.md:237-250`）。                                   |
| Chrome Web Store 审核与政策变更                         | 中（发布时间不确定） | 上架商店               | 资料、权限说明与产物校验可本地完成；审核时长不纳入工程人日，也不以审核通过替代功能验收。                                                          |
| IndexedDB 配额及清理时机                                | 中                   | 缓存治理               | 现有 512 MiB 是应用软上限，不能代表浏览器实际可用配额；预淘汰与失败提示需要保留当前播放保护键。                                                   |
| Chrome 119 上 `runtime.getContexts()` 与 Offscreen 行为 | 高（v0.2 发布门槛）  | 最低版本降级、恢复播放 | 用真实 Chrome 119 回归 API 探测、创建、冷启动恢复；不能只依赖类型检查或 mock。                                                                    |
| 文档事实与代码版本号漂移                                | 中                   | 发布质量               | 将版本源、最低 Chrome 版本都纳入 CI 与 zip 断言；发布文档通过脚本或检查清单同步。                                                                 |

## 6. 版本号治理：单一事实源

**方案：** `package.json.version` 是扩展版本唯一事实源；WXT manifest 只消费该值，不另写 `manifest.version`。最低 Chrome 版本用一个版本常量模块生成/校验 WXT、发布脚本与 CI 断言，避免 119/150 在多处手工复制。若短期不做生成式常量，至少由 CI 解析实际构建产物并对照唯一配置值；不能只靠注释约定。

**必须同步或由脚本验证的位置：**

| 位置                                                                                                           | 作用                                 | R1 已读到的行/治理动作                                                                        |
| -------------------------------------------------------------------------------------------------------------- | ------------------------------------ | --------------------------------------------------------------------------------------------- |
| `package.json`                                                                                                 | 扩展版本唯一事实源                   | WXT 从 package 读取版本（`wxt.config.ts:26-27` 注释；manifest 生成见 `wxt.config.ts:19-28`）  |
| `wxt.config.ts`                                                                                                | `minimum_chrome_version` 与 manifest | 当前声明 150；v0.2 目标改为 119，并由 CI 对照（R1 `docs/product/tech-boundaries.md:290-297`） |
| `scripts/verify-package.mjs`                                                                                   | zip 版本、最低 Chrome 断言           | `REQUIRED_MIN_CHROME_VERSION` 当前 150（R1 `docs/product/tech-boundaries.md:294-299`）        |
| `.github/workflows/ci.yml`                                                                                     | 生产 manifest 断言                   | 当前版本断言需同步最低 Chrome 版本（R1 `docs/product/tech-boundaries.md:297`）                |
| `tests/real-tts/release-zip.spec.ts`                                                                           | release zip 版本门槛测试             | R1 指出断言当前为 `150`（`docs/product/tech-boundaries.md:298`）                              |
| `tests/unit/services/offscreen-service.test.ts`                                                                | 探测 API mock                        | `hasDocument` mock 改为 `runtime.getContexts`（R1 `docs/product/tech-boundaries.md:299`）     |
| `README.md`、`docs/overview.md`、`docs/release-notes.md`、`docs/development.md`、`docs/testing-and-release.md` | 面向用户/开发者的最低版本与发行文案  | R1 记录的文案位置清单见 `docs/product/tech-boundaries.md:104,300`；更新时以构建 manifest 为准 |
| `pnpm-lock.yaml`                                                                                               | 锁文件包版本同步                     | 只在 package 元数据/依赖命令要求时由 pnpm 更新，不手改版本副本                                |

**CI / 发布脚本断言：**

1. 构建后读取 `.output/chrome-mv3/manifest.json`，断言 `version === package.json.version`，`minimum_chrome_version === MIN_CHROME_VERSION`。
2. `pnpm zip` 生成的 zip 中 manifest 使用同一断言；脚本失败时输出实际值与期望值，不允许仅 warning。
3. 发布说明从 tag 或 package 版本生成；最小 Chrome 版本从同一常量生成，不在测试、注释与商店文案中保留孤立数字。
4. CI 搜索受管控文档的最低版本声明，或者校验发布说明生成结果；禁止把整份历史变更记录简单替换成当前版本。
5. 预发布检查同时确认实际产品版本为 package 基线后的预期 tag；已观测的旧 `0.1.0` 字面量位于 `README.md:16,22`、`docs/development.md:7`、`docs/overview.md:11,245,288`、`tests/real-tts/release-zip.spec.ts:35`，逐项生成或改正，不把它们当作当前版本。当前事实源为 `package.json:3`（0.1.1）。

## 7. 排期依赖顺序

1. 先验证 PDF/EPUB 解析器、worker 与包体积，再定 v0.2 文件导入边界。
2. 同一 v0.2 迭代完成 Chrome 119 探测与冷启动恢复修复；两者共用真实浏览器验收窗口。
3. 缓存可见性与多角色属于 v0.3；不得因缓存优化删掉正在播放的保护键。
4. Provider capabilities 先于第二 Provider；权重切换与上传只有在上游契约可用后才从阻塞列表移入排期。
5. i18n 与商店资料从 v0.5 开始，不能让商店审核时长挡住本地开发验收。

## 8. 已知工程前置问题

- 本轮源码核对中，`src/entrypoints/workbench/App.tsx:26,48` 的 state 联合与 `src/types/article.ts:1` 的 `SourceType` 一致，无法仅凭 `setSourceType(saved.article.sourceType)` 确认 R1 提到的 TS2345（本轮未运行 compile）；PDF/EPUB 扩展来源时应把 state 改为复用 `SourceType`，并与 `src/messaging/validate.ts:14,65-70` 同步，避免类型与运行时白名单漂移。[落点: `src/entrypoints/workbench/App.tsx`、`src/types/article.ts`、`src/messaging/validate.ts`]
- 改 `createCacheKey` 或 `Article` 签名会影响 cache-key、lifecycle、playback-controller、article-service、history-repository 五个 spec 回归（`tests/unit/cache/cache-key.test.ts`、`tests/unit/cache/lifecycle.test.ts`、`tests/unit/playback/playback-controller.test.ts`、`tests/unit/storage/article-service.test.ts`、`tests/unit/storage/history-repository.test.ts`）；改动前应以当前分支实际测试结果复核。[落点: `src/core/cache/cache-key.ts`、`src/types/article.ts`、上述五个测试文件]
