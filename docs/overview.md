# GPT-SoVITS 阅读器 · 项目总结与宣传

> 让眼睛休息，让耳朵上班。
> 把网页正文交给你本机的 GPT-SoVITS，用你训练的声音，一句一句读给你听。

**30 秒版**：点一下「提取并朗读」，扩展会提取当前网页正文（有选区时优先读选区），按中英文混排分句，逐句发给你本机的 GPT-SoVITS Fabric 合成，再在后台连续播放。关掉 Popup，声音继续；第二次读同一篇，命中缓存的句子不再请求 TTS。

| 项目     | 内容                                                                 |
| -------- | -------------------------------------------------------------------- |
| 名称     | GPT-SoVITS 阅读器                                                    |
| 版本     | v0.1.0                                                               |
| 形态     | Chrome / Edge 119+ 扩展（Manifest V3）                               |
| 技术栈   | WXT 0.19 · Vite 5 · React 19 · TypeScript strict · Zustand · Dexie 4 |
| 语音后端 | 本机 GPT-SoVITS Fabric，OpenAI 兼容，默认 `http://127.0.0.1:9881/v1` |
| 仓库     | https://github.com/OYO23333/SoVITS_Webpage_reader                    |
| 分发     | 未上架 Chrome Web Store；开发者模式加载，或使用自建 ZIP              |
| 许可     | 仓库暂未附 LICENSE 文件；使用/分发前请先与作者确认                   |

## 一、它解决什么问题

长文的问题通常不是「找不到」，而是「读不完」：

- 收藏夹里堆了几十篇，通勤、洗碗、散步时手上有空，眼睛却没空。
- 丢给云 TTS，正文要离开本机，按量计费，声音还不是你自己的。
- 复制到本地 TTS 工具，又失去了网页里的句级高亮、点读和进度。

这个扩展把这条链路放回浏览器和本机：

1. **提取**：用 Mozilla Readability 在页面副本上抠出正文；有选区时优先用选区。
2. **分句**：中英文混排、缩写、省略号、引号、括号、长句都按「读起来顺口」切分，保留原文偏移。
3. **合成**：逐句请求你配置的 GPT-SoVITS 服务，默认是本机 Fabric 的 `/audio/speech`。
4. **播放**：Offscreen Document 里用 `HTMLAudioElement` 连续播放；先合成当前句，确认开始播放后，再按 `prefetchCount`（默认 2）预取后文。

它不替代 GPT-SoVITS，也不自带声音模型。它是「网页正文 → 你的 TTS」之间的一层桥。

## 二、给谁用

| 你是谁                           | 它能帮你                                                 |
| -------------------------------- | -------------------------------------------------------- |
| 长文 / 论文 / 技术文档重度读者   | 把收藏夹里的长文在通勤、家务、散步时听完                 |
| 视力易疲劳 / 干眼症              | 让眼睛休息，耳朵接班                                     |
| 中文 + 英文混读学习者            | 中英混排自动分句，句级高亮跟读                           |
| 自己克隆过声音的 GPT-SoVITS 玩家 | 让你训练的角色读网页，而不是系统机械音                   |
| 默认本机部署、在意正文去向的人   | 正文只发往 `127.0.0.1`；不连业务后端、不要账号、没有遥测 |

> 注意：只有默认的本机 Fabric 部署才是「正文不出本机」。如果你把服务地址改成局域网或公网地址，正文会发往该地址。

## 三、核心亮点

### 01 用你自己的声音读网页

接 GPT-SoVITS Fabric 的 OpenAI 兼容接口（`GET /audio/voices` + `POST /audio/speech`），在扩展里直接列出 Fabric 里的角色，一键切换。声音、参考音频和参考文本由 Fabric 按角色管理，扩展只保存 `voiceId` / `voiceName`。

也保留旧 `api_v2` Profile（`POST /tts`），支持参考音频路径、参考文本、文本语言、切分方式与完整推理参数；但它目前只有请求映射单测，**未在真实 api_v2 部署验证 WAV**。优先用 Fabric Profile。

### 02 为「读出来」设计的分句

不是简单按句号切。中英文混排、缩写、省略号、引号、括号、长难句都按「读起来顺口」重新切；分句保留原文 `charStart/charEnd`，短句合并取原文切片，不插入空格。工作台里可以逐句点读，点哪句从哪句开始。

### 03 双进度，暂停不等于终止

Popup 和工作台都有双进度条：

- **紫色填充**：全篇已就绪句数（含历史缓存命中），表示「合成到哪了」。
- **圆点**：当前朗读句的段中点；全篇读完时走到轨道末端，表示「读到哪了」。

控制语义也分得清：

- **暂停**：只停朗读，保留句内位置，后台继续为后文合成；恢复时从暂停位置继续。
- **终止**：停朗读、停调度、停 Offscreen，清活动会话、句内偏移和高亮；但保留文章、当前句序号、缓存、历史与 `stopped` 断点。下次播放从该句句首开始，不保留句内毫秒偏移。

### 04 三种入口，各管一段

| 入口       | 能做什么                                                         | 边界                                                                |
| ---------- | ---------------------------------------------------------------- | ------------------------------------------------------------------- |
| Popup      | 选区优先提取、提取并朗读、双进度、播放控制、打开工作台           | 不承载正文编辑和完整设置                                            |
| 阅读工作台 | 正文编辑、分句点读、朗读历史、完整声音设置（左侧栏「声音设置」） | 需单独打开；顶部「高级设置」也会跳到声音设置                        |
| 页面浮层   | 当前句、句内时间、上一句/下一句、暂停/继续、终止、打开工作台     | 无进度条；「声音」页是嵌入版，保存/试听被禁用，需点「打开完整设置」 |

快捷键默认 `Alt+Shift+P` 播放/暂停、`Alt+Shift+S` 终止，可在 `chrome://extensions/shortcuts` 修改。

### 05 缓存与恢复：第二次不再重合成

- 缓存键包含完整音色指纹：`CACHE_VERSION`、provider type / `baseUrl` / `apiProfile`、规范化文本、preset id/revision、文本语言 / 提示语言 / 参考文本、辅助参考路径、`voiceId` / `voiceName`、参考音频哈希、GPT/SoVITS 权重、推理参数、分段器版本。
- 在音色、参数、服务地址不变且缓存未被淘汰时，同一篇文章第二次朗读，已合成句直接命中缓存，不再请求 TTS。
- 缓存上限默认目标 512 MiB；合成写入后异步触发 LRU（15 秒节流），保护当前 `cacheKey`，占用可暂时超过上限。设置页能看用量、清空缓存，**不能改上限**。
- `audioCacheMeta` 只用于用量统计与存在性检查；缓存命中和播放仍在 Service Worker / Offscreen 里读 Blob。
- 会话写入 `chrome.storage.session`；Offscreen 里的音频继续播，SW 重启后 `SessionRegistry.adopt()` 接管仍在播放的会话。`loading` 会自动续跑，`paused` 需手动继续，`playing` 可由 `timeupdate` 校正；高亮是否回到原句不保证。

## 四、和同类方案比

| 方案                | 你得到什么                                   | 代价 / 边界                                            |
| ------------------- | -------------------------------------------- | ------------------------------------------------------ |
| 浏览器自带朗读      | 零配置、系统音色、基础播控                   | 音色固定，不能用你自己的 GPT-SoVITS 角色               |
| 商业云 TTS          | 开箱即用、音色多、跨设备                     | 正文上传第三方、按量计费；声音通常不是你自己训练的     |
| 复制到本地 TTS 工具 | 可用自建声音                                 | 手工搬运文本；网页内的句级点读、进度、缓存用不上       |
| 本扩展              | 网页内提取、分句点读、双进度、缓存、后台连播 | 需自部署 Fabric 和 GPU；Chrome/Edge 119+；不是开箱即用 |

它不是「装了就能用」的云服务：你需要先跑起 GPT-SoVITS Fabric、准备角色和参考音频，合成速度取决于 GPU、模型和句长。仓库没有附带跨机器性能基准，首句延迟请以你自己的机器为准。

## 五、隐私与数据边界

### 默认数据流

1. 正文 / 选区 → 内容脚本里的 Readability（在 `document.cloneNode(true)` 副本上运行，不改原页面）。
2. 分句 → Service Worker 逐句 `POST` 到你配置的 TTS 地址。
3. 返回 WAV → IndexedDB 缓存 → Offscreen Document 播放。

默认地址是 `http://127.0.0.1:9881/v1`，所以正文只在本机进程间流动。扩展没有业务后端、账号系统或遥测上报。

如果你把服务地址改成局域网/公网地址，正文会发往该地址；这是你自己的部署选择，不是「全文不出本机」。远程部署时请使用可信网络，必要时在反向代理层加鉴权。

### 权限清单

- `storage`：设置与当前播放会话。
- `activeTab`：用户点「提取并朗读」时读取当前标签页。
- `scripting`：按需注入 `reader.js`。
- `offscreen`：后台播放音频。
- `optional_host_permissions`：`http://*/*`、`https://*/*`；保存/读取角色时按 TTS origin 申请。没有永久 `host_permissions`，也没有 `<all_urls>`。

`baseUrl` 只允许 http/https，拒绝内嵌账号密码。

### 本地保存了什么

| 存储                               | 内容                                           | 删除边界                                           |
| ---------------------------------- | ---------------------------------------------- | -------------------------------------------------- |
| `articles`                         | 标题、来源 URL、作者、正文纯文本               | 目前没有单篇删除 UI；卸载扩展 / 清除扩展数据会删除 |
| `articleSegments`                  | 分句文本、原文偏移、哈希                       | 随文章 / 扩展数据                                  |
| `playbackStates`                   | 当前句序号、句内偏移、状态、语速               | 随扩展数据；历史条数设为 0 只隐藏历史，不删文章    |
| `segmentHistory`                   | 文章标题 + 句子摘要，默认 20 条（0–50）        | 调低上限立即裁剪；设为 0 清空句子历史              |
| `voicePresets`                     | 接口 / 预设配置、参考文本与路径（api_v2 使用） | 随扩展数据                                         |
| `audioCache` / `audioCacheMeta`    | WAV Blob、用量元数据                           | 「清空音频缓存」只清这两张表，不动文章、历史、进度 |
| `synthesisJobs`                    | 任务状态、截断后的技术错误摘要                 | 随扩展数据                                         |
| `chrome.storage.local` / `session` | 轻量设置 / 当前播放会话                        | 随扩展数据；`session` 随浏览器会话                 |

### 日志与错误

- 常规日志只记录时间、耗时、状态码和截断后的错误摘要；不主动记录完整正文、参考文本或 token。
- 上游错误摘要可能包含正文/参考文本片段；失败任务的 `synthesisJobs.errorMessage` 会持久化技术摘要。
- 非结构化错误体最多读取 300 字节；结构化错误体最多 16 KiB；日志摘要截断到 300 个字符；音频响应上限 64 MiB。
- 已登记错误统一走 `toUserMessage()`；未登记异常可能显示原始 `message`。
- 音频响应只检查 RIFF/WAVE 头，拒绝明显不是 WAV 的响应，不做完整性校验。

### 试听隔离

Offscreen 里有两个 `HTMLAudioElement`：文章播放器 + 独立试听播放器。试听使用 `voice-test:` 前缀的缓存键，播完即删；文章开始播放会停止并清理试听，避免互相覆盖状态。

## 六、安装与配置

### 前置条件

1. 本机已部署并启动 GPT-SoVITS Fabric，在「其他 → API 与 MCP」开启 OpenAI 兼容接口，默认监听 `http://127.0.0.1:9881/v1`。
2. Chrome / Edge 119+。Offscreen 文档的存在性探测使用 `chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']})`（Chrome 116+）；下限取 119 是因为 PDF.js `6.5.438` 依赖 `Promise.withResolvers`（Chrome 119+）。
3. Node.js >= 20，pnpm 10。

### 构建扩展

```bash
git clone https://github.com/OYO23333/SoVITS_Webpage_reader.git
cd SoVITS_Webpage_reader
pnpm install
pnpm build
```

打开 `chrome://extensions` → 开启「开发者模式」→「加载已解压的扩展程序」→ 选择 `.output/chrome-mv3`。

开发调试用 `pnpm dev` 加载 `.output/chrome-mv3-dev`；两套产物不要混用，WXT 只在 serve 模式给开发版注入 `localhost` CSP。

### 配置声音

1. 点工具栏图标 →「阅读工作台」。
2. 左侧栏点「声音设置」（顶部「高级设置」也会跳到这里）。
3. 接口类型选「GPT-SoVITS Fabric（OpenAI 兼容）」，服务地址填 `http://127.0.0.1:9881/v1`。
4. 点「读取角色」，选择你训练好的角色（本机实测示例：`run_v1`）。
5. 「保存配置」→「连接测试与试听」。连接测试会先确认 `/audio/voices` 中存在该角色，再请求 `/audio/speech` 并返回 WAV；听到声音即配置成功。

独立 Options 页已移除，设置全部并入工作台。页面浮层里的「声音」页是嵌入版，保存/试听被禁用，改动不会落库；需要点「打开完整设置」回工作台。

### 最小验收

- 任意网页点「提取并朗读」；有选区时优先读选区。
- 首句开始播放；关掉 Popup，声音继续。
- 暂停/继续正常；终止后文章、当前句序号、缓存、历史仍在，再播从该句句首开始。
- 工作台能看到正文与分句、朗读历史；点某句从该句开始。
- 第二次读同一篇（音色/参数/地址不变），已合成句不再请求 TTS。

### 发布包

```bash
pnpm release:package
```

会执行 `pnpm zip && pnpm verify:package`，生成 ZIP 和 `SHA256SUMS`。`SHA256SUMS` 是 ZIP 内逐文件摘要，需要解包后在解压目录执行：

```bash
sha256sum --check SHA256SUMS
```

当前未上架 Chrome Web Store；16/48/128 图标已接入 manifest，商店截图、权限说明和发布文案仍待准备。

## 七、常见问题

**Q：必须要 GPU 吗？**

A：GPT-SoVITS Fabric 是本地推理，强烈推荐 NVIDIA GPU。纯 CPU 也能跑，但首句延迟会明显变长；仓库没有跨机器基准，不能给具体秒数。

**Q：支持哪些语言？**

A：分句支持中英文混排。实际语种由 Fabric 角色/模型决定；Fabric Profile 只发 `model`、`voice`、`input`、`response_format`、`speed`，不发送 `text_lang` / `prompt_lang`。旧 `api_v2` Profile 才有自动/中/英/日/韩/粤语选项，且未在真实部署验证。

**Q：缓存上限能在设置里改吗？**

A：不能。默认目标 512 MiB，设置页只显示用量和「清空音频缓存」。LRU 在合成写入后异步触发、15 秒节流，保护当前 `cacheKey`，占用可暂时超过上限。

**Q：关了浏览器，下次能接着读吗？**

A：关闭浏览器会停止播放。浏览器会话内，SW 重启可由 `chrome.storage.session` 接管：`loading` 自动续跑，`paused` 需手动继续，`playing` 可由 `timeupdate` 校正；高亮不保证自动恢复。浏览器关闭后，从「朗读历史」按句序号重开，句内偏移归零，需要手动开始。

**Q：换文章/换角色，缓存会串吗？**

A：不会。缓存键包含 provider type、`baseUrl`、`apiProfile`、规范化文本、preset id/revision、语言与参考文本、辅助参考路径、`voiceId`/`voiceName`、参考音频哈希、GPT/SoVITS 权重、推理参数和分段器版本；换角色、换地址、换参数都会换键。

**Q：能读 PDF / EPUB 吗？**

A：暂未实现，见「已知限制与路线图」。

**Q：可以把 TTS 地址填成远程吗？**

A：可以，但正文会发往该地址。默认本机地址才是「正文不出本机」；远程部署请自行加鉴权、限流和网络隔离。

**Q：为什么要求 Chrome 119+？**

A：Offscreen 文档的存在性探测用 `chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']})`（Chrome 116+），不再依赖 Chrome 150 才提供的 `chrome.offscreen.hasDocument()`。下限取 119 是 PDF.js `6.5.438` 用了 `Promise.withResolvers`（Chrome 119+）。早期版本曾把下限写成 Chrome 150，随 `runtime.getContexts()` 改造已下调。

**Q：旧 `api_v2` 能用吗？**

A：保留用于非 Fabric 部署，支持参考音频路径/文本、语言、切分和完整推理参数；但只有请求映射单测，未在真实 api_v2 部署验证 WAV。优先用 Fabric Profile。

**Q：扩展会上传参考音频吗？**

A：扩展本身不上传参考音频文件。Fabric 按角色管理参考音频，扩展只保存 `voiceId` / `voiceName`；`api_v2` 保存服务端路径和参考文本。

**Q：为什么没上架商店 / 没有 LICENSE？**

A：当前是 v0.1.0，未提交 Chrome Web Store，需开发者模式加载；仓库暂未附 LICENSE 文件，使用/分发前请先与作者确认。

## 八、技术架构

| 层       | 组件                                                                             | 职责                                     |
| -------- | -------------------------------------------------------------------------------- | ---------------------------------------- |
| 入口     | Popup / Workbench / 页面浮层                                                     | 提取、编辑、点读、播控、设置             |
| 消息     | `src/messaging/protocol.ts`                                                      | 类型化 `chrome.runtime` 消息             |
| 调度     | `PlaybackController` / `SerialScheduler` / `PlaybackEffects` / `SessionRegistry` | 状态机、串行合成、预取、历史、会话接管   |
| 存储     | Dexie 4                                                                          | 文章、分句、进度、历史、音频缓存、任务   |
| 播放     | Offscreen Document                                                               | 文章 `HTMLAudioElement` + 独立试听播放器 |
| Provider | `src/providers/gpt-sovits`                                                       | Fabric OpenAI 兼容 / 旧 api_v2           |

几条实现约束：

- `offscreen/play`、`offscreen/control`、`offscreen/voice-test` 只由 Offscreen 监听；background 不注册同名 handler，避免抢消息导致「显示播放中但无声」。
- SW 不是常驻播放器；会话靠 `chrome.storage.session` 的 `reader:activePlayback` 恢复，`SessionRegistry.adopt()` 接管 Offscreen 里仍在播放的会话。
- 缓存命中/播放仍在 SW / Offscreen 读 Blob；`audioCacheMeta` 只用于用量统计与存在性检查。
- 高亮用 CSS Custom Highlight API，不支持时回退 outline；载荷带 `textQuote`、`occurrenceIndex`、`charRatio`，按上下文多候选定位。
- 分段保留原文偏移；`createSegments` 哈希并发上限 8；所有 fetch 可中止、有超时，超时/取消覆盖响应体读取。
- 重试最多 3 次，只重试 `retryable` 错误，退避 300 / 600 ms；`Abort` 不重试。

## 九、质量与当前状态

### 自动化

- **单元测试**：2026-12-09 本地 `pnpm test` 通过 30 个文件 / 176 项。
- **覆盖率**：`pnpm test:coverage` 当前 80.81% lines/statements、76.69% branches、88.05% functions（2026-12-09 实测）。统计范围只含 `src/core`、`src/providers`、`src/storage`（排除 `*.d.ts` 和 `index.ts`）；CI 门槛为 lines/functions/statements 60%、branches 55%。
- **E2E**：2026-12-08 本次文档核对时本地 `pnpm test:e2e` 通过 21 项（真实 Chromium 加载扩展 + mock TTS），覆盖播放、停止恢复、清缓存重合成、冷启动、Offscreen 重建、历史恢复、网页提取。
- **CI 配置**：`compile / test:coverage / lint / format:check` → `build` + manifest 断言 → E2E → `release:package`；`v*` tag 配置为校验版本与 `SHA256SUMS` 后创建 GitHub Release。远端 CI 状态请以仓库 Actions 为准；本文不声称全绿。

### 人工验收

`docs/manual-acceptance.md` 有完整清单，但以下项目尚未取得「已通过」证据，发布前应补测：

- B4 双进度真机表现
- D10 旧 `api_v2` 真机返回 WAV
- F2 真机控制台日志检查
- Windows Chrome 的 SW 回收时序
- 干净 Chrome 解压加载发布 ZIP

### 发布状态

- 版本唯一来源是 `package.json`，当前 `0.1.0`。
- 16/48/128 图标已接入 manifest 与 `action.default_icon`。
- 未上架 Chrome Web Store；商店截图、权限说明和发布文案待准备。
- `SHA256SUMS` 记录的是 ZIP 内逐文件摘要，用户需解包后执行 `sha256sum --check`；发布工作流中的校验步骤本次未实跑，发布前应确认它在解包目录执行。
- 仓库未附 LICENSE 文件。

## 十、已知限制与路线图

### 当前限制

- Chrome / Edge 119+（Offscreen 探测走 `runtime.getContexts()`；下限 119 来自 PDF.js `6.5.438` 的 `Promise.withResolvers`）。
- Fabric Profile 只支持角色与语速；语言、参考文本、推理参数只在旧 `api_v2` Profile 可用，且未真机验证。
- 音频缓存上限固定 512 MiB，UI 只能看用量/清空，不能调整。
- PDF 文本抽取内核已实现（`src/core/extraction/pdf/`，纯库 + 单测），但 PDF/EPUB 的打开入口与阅读器 UI 尚未接入；站点规则、单篇删除、完整任务历史后台视图也都没有。
- 多 Provider 目前只有 `gpt-sovits`。
- 句内圆点停在段中点，没有毫秒级插值。
- 没有跨机器性能基准；首句延迟取决于 GPU、模型和句长。

### 路线图

- PDF / EPUB 阅读
- 站点规则（按域名自定义提取选择器）
- 自动权重切换、上传参考音频到 Fabric
- 完整任务历史后台视图
- 多 Provider 抽象
- 句内毫秒级圆点插值
- Chrome Web Store 上架与真实界面截图

## 十一、宣传文案素材

### 一句话介绍

把网页正文交给你本机的 GPT-SoVITS：用你训练的声音分句朗读，关掉弹窗也能继续。

### Chrome Web Store 简短描述（≤132 字符）

用本机 GPT-SoVITS 朗读网页：中英分句、句级高亮、后台连播，正文默认不出本机。

### 详细简介

长文收藏了很多，真正读完的没几篇。GPT-SoVITS 阅读器把当前网页（或选中的段落）提取成正文，按中英文混排分句，发给你本机的 GPT-SoVITS Fabric 合成，再在后台一句一句播放。你可以用自己训练的角色，也可以随时暂停、跳句、终止；关掉 Popup，声音继续。已合成的句子会按完整音色指纹缓存；缓存未淘汰且音色/参数/地址不变时，第二次朗读不再请求 TTS。默认只连 `127.0.0.1`，不需要账号，也没有业务后端。

它不是一个开箱即用的云服务：你需要自己部署 GPT-SoVITS Fabric，准备可用的角色和 GPU。作为交换，正文默认留在本机，声音和控制权也在你手里。

### 社交媒体（技术向）

给 Chrome 写了个本机 TTS 阅读器：Readability 提取正文 → 中英分句 → GPT-SoVITS Fabric 合成 → Offscreen 后台连播。MV3 SW 被回收后能接管会话，音频按音色指纹缓存，双进度条区分合成与朗读。默认只连 `127.0.0.1`，无账号无遥测。需要自部署 Fabric，Chrome/Edge 119+。

### 社交媒体（普通向）

把网页变成你的声音：装个扩展，点一下，它就用你训练的 GPT-SoVITS 角色把长文读给你听。可以暂停、跳句、关掉弹窗继续；第二次读同一篇，命中缓存的句子不用再合成。适合通勤、干眼症、中英混排长文。

### 标题备选

- 让眼睛休息，让耳朵上班：给长文读者的本地 AI 朗读扩展
- 你的声音，读你的网页
- 把 GPT-SoVITS 装进 Chrome：网页正文，分句朗读

## 十二、适用声明

本扩展只做「网页正文 → 本机 GPT-SoVITS」的桥接，不提供声音模型。请确保你拥有所使用声音模型的合法权利，不要用他人声音冒充、诈骗或制作侵权内容；朗读受版权保护的内容时，请遵守来源网站条款和当地法律。远程部署 TTS 时，正文会离开本机，请自行评估网络与信任边界。

## 相关文档

- [架构设计](architecture.md)
- [开发与排障](development.md)
- [测试与发布](testing-and-release.md)
- [人工验收清单](manual-acceptance.md)
- [分句设计](text-segmentation.md)

---

**让眼睛休息，让耳朵上班。**
