# 体验边界与交互方案（R2）

> 范围：Chrome 兼容性、缓存管理、首句延迟。
>
> 设计原则：UI 只报告已确认的状态；后台仍在运行时给出可取消/可继续入口，不把“请求已发送”当成“已播放”。
>
> 所有新增耗时区间均为估算，不是当前性能基线或 SLA。

## A. Chrome 119+ 降级与播放恢复

### A1. 技术边界转成可见行为

技术事实是：0.1.1 的运行时代码三处调用 `chrome.offscreen.hasDocument()`，R1 记录其最低版本为 Chrome 150；v0.2 W1（commit `fa67c2d`）已统一改为 `chrome.runtime.getContexts()`（116+），`manifest.minimum_chrome_version` 同步下调为 `"119"`。下限取 **Chrome 119** 而非 116：`getContexts` 本身 116 就有，但 PDF.js `6.5.438` 依赖 `Promise.withResolvers`（Chrome 119+），运行时最低版本由它决定。**Chrome 116 已明确放弃**，不作为兼容或验收目标（R1 `docs/product/tech-boundaries.md:16-38,40-48`）。

| Chrome 版本 | 实际行为                                                                     | 用户看到                                                                                   | 用户不看到                                                                        |
| ----------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| 119         | 以 `runtime.getContexts()` 查询当前扩展的 `OFFSCREEN_DOCUMENT`；需要时创建。 | Popup 与 Workbench 正常显示朗读入口；首次创建或冷启动恢复时可能短暂显示“正在连接播放器…”。 | 不显示“此版本不支持”或“升级至 150”；不要求用户重装，仅因 Offscreen 探测发生改变。 |
| 120         | 与 119 使用同一探测路径与功能边界。                                          | 与 119 相同的播放、暂停、缓存和恢复状态。                                                  | 不制造 119 与 120 之间不存在的功能差异，也不展示 API 名称。                       |
| 150         | 仍使用同一 `getContexts()` 代码路径，避免分版本分叉。                        | 与 119、120 一致；成功恢复后显示当前真实播放状态。                                         | 不显示“150 专属”标识，不调用旧 `hasDocument()` 作为特殊优化。                     |
| 低于 119    | 扩展安装门槛拒绝安装；既有开发者临时加载情形由运行时错误提示兜底。           | Popup 内联升级提示；商店描述写明最低版本。                                                 | 不给可点击但无效的朗读按钮，不显示无限重试状态。                                  |

[落点: `src/services/offscreen-service.ts`、`wxt.config.ts`、`src/entrypoints/popup/`、`docs/testing-and-release.md`]

版本详情不属于核心阅读 UI。除安装门槛或恢复失败外，Popup 不展示 Chrome 版本检测“仪表盘”；避免让用户为已兼容的浏览器操心。

### A2. SW 冷启动恢复：先验证播放器，再承诺播放

冷启动路径会接管持久化会话并启动 `run()`；当前 `restoreFromStorage()` 在 `playback-controller.ts:121-123` 直接调用 `run()`，而首句通过 `requestOffscreenPlay()` 发消息在 `:308-318`。Offscreen 可能因停止播放约 30 秒被关闭；未先重新创建时，消息没有接收方（R1 `docs/product/tech-boundaries.md:86-97`）。

交互应按下面的确认顺序实现：

1. 恢复存储的文章、句号、偏移和会话；UI 显示“正在恢复阅读位置…”，此时状态不是 `playing`。
2. 在恢复 `run()` 中静默调用 `ensureOffscreen(signal)`；成功后才发 `offscreen/play`。
3. 仅收到匹配 `sessionId`、`ordinal` 且 `applied` 的播放确认，才将状态设为 `playing`。正常路径已有 Offscreen 确认后设置状态的约束（`src/core/playback/playback-controller.ts:319-338`）。
4. 若重建或发送失败，保留文章位置和可恢复会话，展示继续气泡；不要把异常吞掉后继续显示播放中。
5. 点击继续时再次确保 Offscreen，再重放当前句；多次点击必须合并为一个创建事务，不得并行创建文档。

| 状态/触发          | 中文原文                                 | 动作与状态约束                                                   |
| ------------------ | ---------------------------------------- | ---------------------------------------------------------------- |
| SW 恢复刚开始      | `正在恢复阅读位置…`                      | 中性状态；播放器按钮禁用重复启动，停止操作仍可用。               |
| Offscreen 创建中   | `正在连接播放器…`                        | 不旋转无限 loading；显示短进度条或静态连接图标。                 |
| 播放确认成功       | `已恢复播放`                             | `playing` 只由当前会话的 Offscreen 成功确认触发。                |
| Offscreen 重建失败 | `播放器暂不可用。点击“继续”重新连接。`   | 保持 `paused`/可恢复态，不显示 `playing`；气泡主按钮为“继续”。   |
| 继续重试中         | `正在重新连接并继续…`                    | 按钮禁用到本次结果返回，停止操作仍有效。                         |
| 重试仍失败         | `连接播放器失败，请检查扩展状态后重试。` | 显示“重试”和“停止”两个动作；错误技术摘要留日志，不覆盖文章位置。 |

[落点: `src/core/playback/playback-controller.ts`、`src/services/offscreen-service.ts`、`src/components/player/PlaybackStatus.tsx`、`src/components/floating/FloatingReadingPanel.tsx`、`src/utils/error-messages.ts`]

产品验收禁止以状态广播或消息发送成功作为“有声”的证据；要验证真实 Chrome 中首句有声音，或 UI 落入可操作的继续提示。自动回归覆盖创建拒绝、Offscreen 已存在、过期会话、重复恢复及用户停止与恢复竞态。

### A3. 版本门槛提示文案

- **Popup 内联提示：** `此扩展需要 Chrome 119 或更高版本。请升级 Chrome 后重新打开扩展。`
- **Chrome Web Store 描述：** `最低要求：Chrome 119（含）或更高版本。`
- **异常兜底（读取不到版本时）：** `无法确认当前 Chrome 版本。请使用 Chrome 119 或更高版本后重试。`

商店版本门槛与 manifest 的 `minimum_chrome_version` 必须一致；扩展已安装但能力初始化失败时，不能把“低于 119”作为未经探测的归因。

[落点: `wxt.config.ts`、`src/entrypoints/popup/`、`README.md`、`docs/testing-and-release.md`、`scripts/verify-package.mjs`]

## B. 缓存管理

### B1. 软上限漏洞与交互修复

现有默认值为 512 MiB；统计走 `audioCacheMeta`，但淘汰只在新合成成功后触发、同一 SW 15 秒节流、清理失败只记录日志；受保护键覆盖所有剩余候选时本轮会放弃淘汰（R1 `docs/product/tech-boundaries.md:254-270`）。

| 技术边界                                               | 用户可见症状                                                       | 交互修复                                                                                                          | 验收信号                                                   |
| ------------------------------------------------------ | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| 触发时机：缓存命中不触发清理；只在合成成功写入后执行。 | 用户反复读缓存命中文章时，长期超限也看不到清理。                   | 在设置页打开时读取轻量元数据；超过预淘汰水位即排队清理。水位默认 85%，先删最旧且未被播放保护的键。                | 当前占用达到 85% 后触发一次清理；页面显示清理前后字节数。  |
| 15 秒节流：同一 SW 内两次清理检查间隔至少 15 秒。      | 刚达到阈值时容量条不马上下降，用户以为按钮没生效。                 | 区分自动后台清理与用户主动清理；主动清理不受自动检查节流阻挡，按钮显示明确完成/失败结果。                         | 主动点击不会被后台节流吞掉；并发主动请求合并或串行。       |
| 放弃淘汰：候选全被当前会话保护时返回 0；异常只写日志。 | 长文朗读期间缓存持续增长；空间不足时仍显示正常，后续合成可能失败。 | 显示“正在播放的音频暂不清理”；可清理非活动文档；当无可淘汰项或 IndexedDB 拒绝时显示实际占用、保留原因与重试入口。 | 不可清理时返回明确原因；绝不显示“清理完成”或虚构占用下降。 |

[落点: `src/services/synthesis-service.ts`、`src/core/cache/eviction-policy.ts`、`src/core/cache/audio-cache.ts`、`src/components/provider/OptionsPanel.tsx`、`src/entrypoints/workbench/`]

### B2. 按文档查看占用

用 `audioCacheMeta` 统计字节数，不把所有音频 Blob 读进内存。R1 说明现有统计只读轻量表（`docs/product/tech-boundaries.md:256-262`）。

**缓存模型（已选定）：** 不新增 `articleCacheRefs` 表。文档维度用现有 `synthesisJobs`（含 `articleId`、`segmentId`、`cacheKey`）按 `cacheKey` 关联 `audioCacheMeta` 聚合，汇总时按 `cacheKey` 去重；`audioCacheMeta` 保持 `cacheKey`、`byteSize`、`lastUsedAt` 三字段；缓存面板不新增表、不改这三字段，因此**不额外升 Dexie version**。注意 T-14 的 `version(4)` 是给 `articles` 加 `[sourceType+contentHash]` 复合索引，与缓存面板无关，两者不要混为一谈。旧缓存若找不到对应 job，显示“未关联文档”，不猜测归属。

**音色维度：决策待定。** `audioCacheMeta` 与 `synthesisJobs` 都没有 preset id，无法可靠分组；在 schema 补上关联前，v0.3 缓存面板不承诺音色分组，也不显示音色字段。

**列表字段：**

| 字段     | 展示定义                                                   | 空值/边界                                                                           |
| -------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| 文档     | 文章标题；副标题显示来源 URL 或“本地文件”及章节/来源标识。 | 已删除文章对应记录显示“已删除的文档”，只展示、不提供单独清除（按文档清理列 v0.4）。 |
| 占用     | 此文档关联的 `byteSize` 合计，显示 MiB 与比例条。          | 无记录显示 `0 MiB`；不把 512 MiB 当浏览器硬配额。                                   |
| 最后使用 | 该文档最近一次 `lastUsedAt`，按本地时区展示。              | 缺字段显示“未知”，不伪造时间。                                                      |
| 操作     | “清除全部缓存”。                                           | 当前播放保护键被跳过时说明剩余项目未删除；v0.3 不提供按文档单独清除。               |

[落点: `src/storage/db.ts`、`src/core/cache/audio-cache.ts`、`src/core/cache/eviction-policy.ts`、`src/storage/repositories/article-repository.ts`、`src/storage/repositories/segment-repository.ts`、`src/entrypoints/workbench/`]

初版聚合只按文章分组；不承诺精确站点配额，也不从标题推断隐私敏感分类。文档列表筛选只在本地运行；v0.3 的删除操作是全量清理，经 `audio-cache.ts` 的现有接口执行并在事务完成后刷新统计。

### B3. 缓存设置页信息架构

| 区块       | 控件 / 默认值                                                   | 初始文案与行为                                                                              |
| ---------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 当前用量   | 只读用量条；显示实际占用 / 软上限。                             | `已用 {used} / {limit}`；可标注“软上限，浏览器实际可用空间可能不同”。                       |
| 缓存上限   | 选择器，默认 `512 MiB`；候选 `256 / 512 / 1024 MiB`。           | `缓存空间上限`；变更仅更新本地淘汰目标，不立即删除当前播放音频。                            |
| 提前清理   | 开关，默认开启；水位默认 `85%`。                                | `达到上限前清理较久未使用的音频`；说明“正在播放的音频会暂时保留”。                          |
| 自动清理   | 开关，默认开启，与现有自动 LRU 保持默认行为。                   | `自动清理旧音频`；关闭后保留用户手动清理入口，并提示缓存可能超过软上限。                    |
| 按文档查看 | 表格，默认按占用从高到低；字段见 B2。                           | `文档占用`；展示文档标题、占用与可能被保护的项目数；`清除前确认` 列 v0.4 待补。             |
| 清理动作   | `清理旧音频`、`清空未播放缓存`；`清除此文档缓存` 列 v0.4 待补。 | 操作后明确显示删除数量与释放字节；全清不静默删除正在播放的键。                              |
| 结果与错误 | 状态条，默认不显示。                                            | 成功：`已清理 {count} 个音频，释放 {size}`；失败：`清理未完成，缓存仍占用 {size}。请重试。` |

[落点: `src/types/settings.ts`、`src/services/settings-service.ts`、`src/core/cache/eviction-policy.ts`、`src/entrypoints/workbench/`]

当前代码只定义 512 MiB 默认值且设置页没有修改入口（R1 `docs/product/tech-boundaries.md:256`）；新增控件须在设置持久化、校验、默认值和用户文案同时落地。容量单位用 MiB，避免把 MB 与 MiB 混为一谈。

## C. 首句延迟感知

### C1. 可感知阶段、估算与反馈

以下区间是**初始 UX 估算**，仅用于状态设计；输入长度、本地 CPU、Fabric 配置、缓存命中、机器负载和服务响应都会改变实际耗时。实际顺序允许重叠：当前 `startExclusive()` 在句子合成前调用 `ensureOffscreen()`，因此“Offscreen 就绪”可提前完成；表中按用户可理解的里程碑显示，不要求内部串行（R1 `docs/product/tech-boundaries.md:274-278`）。

| 阶段           | 估算耗时                                                                | UI 反馈                                                                | 可跳过/退出                                                      |
| -------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------- |
| 提取           | 网页约 0.1–2 秒；本地 PDF/EPUB 约 0.5–5 秒（估算）。                    | 标题骨架与文案 `正在提取正文…`；提取到字数/页数后更新摘要。            | 可取消导入并返回；不能在正文尚未产生时假装已可播放。             |
| 分句           | 一般文本约 0.1–2 秒；长文约 1–8 秒（估算）。                            | 进度文案 `正在整理句子…`；若无法测百分比，展示阶段提示而不是伪百分比。 | 可取消处理；后续支持按章节开始，但首版不跳过必需的当前文本分句。 |
| 首句合成       | 缓存命中约 0.1–1 秒；本地服务冷合成约 1–15 秒（估算，受本机服务影响）。 | `正在生成第 1 句音频…`；明确显示“可先阅读后文”而不承诺其已合成。       | 支持“跳过本句”；继续下一句前显示目标句号，避免无声跳转。         |
| Offscreen 就绪 | 已存在约 0.05–0.5 秒；首次创建约 0.1–2 秒（估算）。                     | 静态连接状态 `正在连接播放器…`；与合成重叠时不重复弹进度。             | 可停止朗读；不向用户暴露内部 Offscreen 名称。                    |
| 首帧出声       | 播放器已就绪约 0.1–1 秒（估算）。                                       | `正在开始播放…`；收到 `applied` 后转为播放控件与实时进度。             | 可暂停/停止；无确认就不进入 `playing`。                          |

[落点: `src/services/tab-reading-service.ts`、`src/services/article-service.ts`、`src/core/segmentation/segment-text.ts`、`src/core/playback/playback-controller.ts`、`src/services/offscreen-service.ts`、`src/entrypoints/offscreen/audio-player.ts`]

页面上的阶段状态应由真实事件驱动：正文创建完成、分句完成、合成 job 完成/命中、Offscreen 创建完成、Offscreen 应用播放请求。事件缺失时显示当前已知阶段，不通过定时器递增假进度。

### C2. 三条落地优化

1. **Offscreen 预热。** 收到文章创建/朗读意图时，将 `ensureOffscreen()` 与正文入库或播放配置读取并行；在用户真正点击播放之前不自动出声。冷启动 `run()` 仍必须自检，预热不能替代恢复路径兜底。

   [落点: `src/entrypoints/background/index.ts`、`src/services/offscreen-service.ts`、`src/core/playback/playback-controller.ts`]

   **用户感知：** 首次按播放时少等一次播放器创建；预热失败时直到点击播放才显示可解释的连接提示，不会误报播放成功。

2. **首句优先合成（短句先行）。** 调度器优先当前 `ordinal` 的待播短句；不因句子长度重排实际阅读顺序。**调度优先级分离列 v0.4 待补**，v0.3 只交付 T-24 预取提前与 T-25 耗时埋点。长句由既有分句规则拆开，只有当前待播分段确认后才播放，后文预取不能抢占首句。

   [落点: `src/core/queue/synthesis-scheduler.ts`、`src/core/playback/playback-controller.ts`、`src/core/segmentation/segment-text.ts`、`src/services/synthesis-service.ts`]

   **用户感知：** 等待阶段可缩短，首句开始后再逐步准备后文；进度文案显示当前句序，用户不会听到“短句排序”造成的内容跳序。

3. **配置读取前移并去重（v0.4 待补，v0.3 无对应任务）。** 在播放会话建立时读取并快照当前 Provider、VoicePreset 与播放设置；同一首句合成路径避免控制器和 `synthesizeSegment()` 重复取 active configuration。配置变更在下一会话或明确定义的刷新点生效。

   [落点: `src/core/playback/playback-controller.ts`、`src/services/synthesis-service.ts`、`src/storage/repositories/preset-repository.ts`、`src/services/settings-service.ts`]

   **用户感知：** 播放启动少一次配置读取；播放期间修改声音时得到一致结果，不会首句用旧音色、后句悄悄切新音色。

### C3. Loading 反例与剩余时间策略

**反例：** 无限旋转图标、每秒增加的假百分比、“马上完成”但没有完成条件、合成等待时整页空白、状态显示播放中但没有 Offscreen 确认。

- 有阶段上限估计时，以该阶段已花时间、近期同一 Provider 的合成延迟和任务剩余量估算 `X`，显示 `预计还需约 {X} 秒`；此数值只在有可用样本且估算稳定时出现。
- 尚无历史样本、任务被重试、服务配置改变、预计值大幅波动或超过阶段估算范围时，立即降级为不确定态：`仍在处理中，耗时取决于本地合成服务。` 不要继续每秒重算一个看似精确的数字。
- 若请求可取消，保留“停止”入口；首句等待阶段提供“跳过本句”。服务失败时给出实际错误摘要的用户友好版本与“重试”，不无限自动重试。
- 首句声音、缓存命中和错误都以任务结果与 Offscreen 回执为准；UI 不以动画结束或客户端计时作为成功证据。

[落点: `src/core/playback/playback-controller.ts`、`src/services/synthesis-service.ts`、`src/components/player/PlaybackStatus.tsx`、`src/utils/error-messages.ts`]

### C4. 预计剩余时间的稳定规则

为避免随意显示倒计时，v0.2 先把时间估算限定为首句合成阶段，不对 PDF 导入、分句和 Offscreen 创建作伪精确预测。

- 延迟样本来源为本地 `synthesisJobs.latencyMs`；不得上传正文、音频、缓存键或时延样本到业务后端。
- 初始策略建议：同一个 Provider / Profile 至少有 5 次成功样本，才尝试显示预计剩余秒数；不足时使用不确定态文案。
- 用近期成功样本中位数作为粗略基线；样本差异过大、当前任务发生重试或服务配置改变时撤掉数字。
- 预计时间只作近似提示，不要承诺完成时刻；超过估算上界仍未完成时切换到“仍在处理中”，不能让数字归零后继续转圈。
- 缓存命中可按已知状态迅速更新，不应沿用冷合成阶段的预测时间。

以上样本数与稳定规则是产品建议，不是已有统计基线；上线前通过本机 Fabric 与冷/热缓存实测校准。

[落点: `src/services/synthesis-service.ts`、`src/storage/repositories/audio-repository.ts`、`src/components/player/PlaybackStatus.tsx`]

### C5. 阶段事件与可操作性

| UI 阶段        | 触发的可观察事件                                              | 允许的用户动作                                  |
| -------------- | ------------------------------------------------------------- | ----------------------------------------------- |
| 提取           | 当前 URL 正文响应，或本地文档解析成功并返回文本。             | 取消导入；若空结果，返回选择其他文件/检查正文。 |
| 分句           | `createSegments()` 完成并得到 segment 数。                    | 取消阅读任务；不显示虚构的百分比。              |
| 首句合成       | 目标句缓存命中，或合成 job 进入 succeeded。                   | 停止；合成时可选“跳过本句”，并确认目标序号。    |
| Offscreen 就绪 | `ensureOffscreen()` 成功，或 `getContexts()` 已找到匹配文档。 | 停止；创建失败时显示继续/重试。                 |
| 首帧出声       | Offscreen 确认当前会话和句号的播放请求已应用。                | 暂停、停止；仅此后 UI 进入 `playing`。          |

阶段切换通过已有消息与服务结果驱动，不新建全局状态变量。重复、过期或被停止会话的事件应丢弃，防止旧任务把当前 UI 推进到“正在播放”。

[落点: `src/services/tab-reading-service.ts`、`src/services/article-service.ts`、`src/core/playback/playback-controller.ts`、`src/services/offscreen-service.ts`、`src/entrypoints/offscreen/audio-player.ts`]

## 交互验收清单

- Chrome 119、120、150 用户界面行为一致；冷启动恢复不得出现假 `playing`。
- 119 以下提示文案同时出现在 Popup 内联状态与商店描述；manifest 门槛为唯一安装判断依据。
- 缓存清理：命中 85% 水位、后台 15 秒节流、全键受保护、IndexedDB 失败四种情形分别有真实可见反馈。
- 用量列表的三个必需字段为文档、占用、最后使用；列表按元数据计算，不读取 Blob 集合。
- 首句链路每个阶段都有稳定状态文案；估算不足时退化为“不确定还需多久”，不使用无限旋转 loading 或假百分比。
- 真实音频开始前，状态仍为连接/加载；匹配的 Offscreen 播放确认后才宣布“正在播放”。

## 证据索引

- Chrome API 使用点、最低版本与三处探测：`docs/product/tech-boundaries.md:16-48`。
- Offscreen 自动关闭与冷启动恢复缺口：`docs/product/tech-boundaries.md:86-97`。
- 缓存上限、触发、节流、保护键与失败路径：`docs/product/tech-boundaries.md:252-270`。
- 首句链路、串行点及优化方向：`docs/product/tech-boundaries.md:272-288`。
- 产品交互中提出的估算值是设计假设，并非上述证据中的性能实测。
