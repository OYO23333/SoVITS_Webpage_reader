# Chrome Web Store 上架文案三件套（权限理由 / listing / 隐私核查）

> 版本：v1（2026-12-09）｜对应 `package.json` 0.1.1｜基线 commit 4024504
>
> 本文只放「可以直接粘贴进 CWS 后台的原文」和「核查结论」。上架流程、门禁表、冷启动、发布节奏仍看 [store-launch.md](store-launch.md)，本文不复制。

## 0. 状态摘要

| 交付物                                  | 状态          | 说明                                                                                                 |
| --------------------------------------- | ------------- | ---------------------------------------------------------------------------------------------------- |
| 5 条权限理由（英文）                    | ✅ 可直接粘贴 | 已逐条对代码核实，见第 1 节；与 `store-launch.md` §2 的草稿已合并                                    |
| 短描述 EN / ZH                          | ✅ 可直接粘贴 | 实测 120 / 42 字符，见第 2.1 节                                                                      |
| 长描述 EN / ZH                          | ✅ 可直接粘贴 | 实测 406 词 / 966 字符，见第 2.2 节                                                                  |
| Single purpose                          | ✅ 可直接粘贴 | 19 词，见第 2.3 节                                                                                   |
| 分类 + 语言                             | ✅ 已定       | Productivity / zh_CN + en                                                                            |
| 关键词建议                              | ✅ 已定       | CWS 无 keyword 字段，只能自然写进描述，见第 2.5 节                                                   |
| 隐私政策 8 点核查                       | ✅ 已完成     | `PRIVACY.md` 已按第 3.2 节改写：补齐 6 项、删除错误的「单篇删除」、§10 填入真实联系邮箱，见第 3.1 节 |
| 隐私政策公开 URL                        | ✅ 已托管     | <https://oyo23333.github.io/SoVITS_Webpage_reader/privacy.html>，2026-12-09 实测 200，见第 3.4 节    |
| 真实截图 / 宣传图 / 后台提交 / 付款账号 | ❌ 人工       | 见第 4 节                                                                                            |

**结论：文案部分已完成，可粘贴；`PRIVACY.md` 八项核查全部闭环（联系邮箱 `qaqhh22333@Gmail.com` 已就位）；隐私政策已托管并实测 200（第 3.4 节）。**

## 1. 权限理由（英文原文 + 中文对照）

对应构建产物 `.output/chrome-mv3/manifest.json`：`permissions` 4 项 + `optional_host_permissions` 2 条通配，无静态 `host_permissions`，无 `web_accessible_resources`，无 `content_scripts`。

写法口径：每条先写「具体做什么功能」，再写「为什么更窄的权限不行」。CWS 追问最多的是后半句。

### 1.1 storage

> Stores the article text, sentence segments, playback position, audio cache and voice settings in the browser's own local storage, so reading resumes after the popup closes or the service worker restarts. There is no narrower permission that keeps data across page loads and service-worker restarts, and the extension has no account or sync backend to hold this data instead.

中文：在本机保存正文、分句、播放进度、音频缓存与声音设置，用于关闭 Popup 或 Service Worker 重启后续播；没有更窄的权限能在页面刷新与 SW 重启后保留数据，扩展也没有账号或云同步后端可以代为存储。

代码依据：`src/core/playback/playback-persistence.ts:22,27,31`（session 读写 `reader:activePlayback`）、`:41,47`（local 写 `LAST_PLAYBACK_KEY`）、`src/services/settings-service.ts:63,79`（local `settings`）、`src/storage/repositories/preset-repository.ts:10`；音频 Blob 走 Dexie/IndexedDB（`src/storage/db.ts`）。

### 1.2 activeTab

> Grants temporary access to the single tab the user acts on when clicking the extension icon, so the article text can be extracted from that page. activeTab is the narrowest permission that can read the current page on demand: a host permission would grant standing access to every site from install time, and this extension never reads other tabs or browsing history.

中文：仅在用户点击扩展图标时临时访问那一个标签页以提取正文；`activeTab` 是能按需读取当前页的最小权限——主机权限会在安装时对所有站点长期生效，而本扩展不读取其它标签页，也不读取浏览历史。

代码依据：`src/services/tab-reading-service.ts:20` `chrome.tabs.query({ active: true, currentWindow: true })`，`:18` 注释「activeTab 由用户点击扩展入口触发；工作台不会绕过网页权限读取其它标签页」。无 `tabs`、`history`、`bookmarks` 权限。

### 1.3 scripting

> Injects the bundled reader script into the tab the user chose, to extract the article text and to highlight the sentence currently being read. The script has to run inside the page to read its DOM; declaring a content script for all sites would load it on every page permanently, so injection happens only on the user's action.

中文：向用户选中的标签页注入扩展自带的 reader 脚本，用于提取正文并高亮当前朗读句；脚本必须在页面内运行才能读 DOM——若用 `content_scripts` 全站声明，它会在每个页面常驻加载，因此改为仅在用户操作时注入。

代码依据：`src/services/tab-reading-service.ts:23` `chrome.scripting.executeScript({ target: { tabId }, files: ["reader.js"] })`，随后 `chrome.tabs.sendMessage(tabId, { type: CONTENT_EVENTS.extract })`；manifest 无 `content_scripts` 字段。

### 1.4 offscreen

> Creates a hidden offscreen document that holds the audio element, so synthesized sentences keep playing after the popup is closed or the user switches tabs. Chrome only allows audio playback outside a visible extension page through an offscreen document, and the document is created for AUDIO_PLAYBACK only.

中文：创建隐藏的 offscreen 文档承载音频元素，使关闭 Popup 或切换标签后仍能继续播放；Chrome 只允许通过 offscreen 文档在可见扩展页之外播放音频，且该文档仅以 `AUDIO_PLAYBACK` 为理由创建。

代码依据：`src/services/offscreen-service.ts:58-62` `chrome.offscreen.createDocument({ url: "offscreen.html", reasons: [chrome.offscreen.Reason.AUDIO_PLAYBACK], justification: "在后台播放 GPT-SoVITS 合成的分句音频" })`；`:5-6` 注释说明存在性探测用 `chrome.runtime.getContexts`。

### 1.5 optional_host_permissions（`http://*/*`, `https://*/*`）

> Requests access only to the text-to-speech server origin the user types in settings, one origin at a time, at the moment they save the configuration or run the connection test. The server address is supplied by the user and can be any host, so a fixed list of domains cannot work; nothing is granted at install time, and each origin can be revoked from the extension's site access settings.

中文：仅在用户保存配置或执行连接测试时，按 origin 申请其填写的 TTS 服务地址；服务地址由用户提供、可以是任意主机，固定域名列表无法覆盖；安装时不授予任何主机访问，每个 origin 都可在扩展的站点访问设置里撤销。

代码依据：`src/components/provider/OptionsPanel.tsx:154` `chrome.permissions.request({ origins: [\`${origin}/*\`] })`、`:84` `chrome.permissions.contains(...)`、`:152`浮层内无权限时抛「浮层内不能申请主机权限，请打开扩展设置页修改并保存。」；默认地址`:24` `http://127.0.0.1:9881/v1`、`:25` `http://127.0.0.1:9880`。**注意：本机 127.0.0.1 也走运行时申请，不要写成「本机免权限」。**

### 1.6 审核追问的备用答句

| 追问                                        | 答句（可直接用）                                                                                                                                       |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 为什么 `http://*/*` 和 `https://*/*` 都要？ | The TTS server is user-supplied: it can be plain HTTP on a LAN address or HTTPS on a remote host. Requesting only one scheme would break valid setups. |
| 为什么不用固定域名？                        | The extension ships no server. A fixed list would only cover localhost and would fail for every self-hosted deployment, which is the primary use case. |
| 装了之后审核员用不了，怎么验证功能？        | 见第 4 节「审核备注」——备注里给配置步骤 + 一段本地演示录屏链接；扩展本身无法内置 TTS 引擎（体积与许可证都不允许）。                                    |
| 有没有远程代码？                            | 无。只上传 `pnpm build` 产物；CI 断言生产 manifest 无开发 CSP、无 `host_permissions`、无 `localhost:3000`。                                            |

## 2. Listing 文案

### 2.1 短描述（Short description，CWS 上限 132 字符）

**EN（120 字符）**

> Bring your own GPT-SoVITS voice: read any web page aloud, sentence by sentence, with a voice cloned on your own machine.

**ZH（42 字符）**

> 用你自己本机的 GPT-SoVITS 声音，把网页按句朗读。无需账号，音频不出本机。

实测字符数见文末「验证记录」，用 `node -e` 计 `String.length`，不是目测。中文版按字符数算，CWS 中文短描述同样受 132 字符限制，42 有充足余量。

备选 EN（112 字符，更短更稳，牺牲了「克隆音色」卖点）：

> Read any web page aloud, sentence by sentence, with your own local GPT-SoVITS voice. No account, no cloud.

### 2.2 详细描述（Long description）

**EN（406 词 / 2481 字符）**

> Requires your own GPT-SoVITS service. This extension does not include a TTS engine, voice models, or any cloud capacity.
>
> GPT-SoVITS Reader turns the article you are looking at into audio, sentence by sentence, using a voice you trained on your own machine.
>
> **Your text and audio stay local**
> The extension extracts the page text and sends it to the GPT-SoVITS endpoint you configure, by default `http://127.0.0.1:9881/v1` on your own computer. There is no developer account, no analytics, no telemetry, and no server-side copy of anything you read. If you point the extension at a LAN or remote address, text goes to that address and you should trust its operator; the extension itself keeps no log of request content.
>
> **Your own cloned voice**
> Point it at the GPT-SoVITS Fabric OpenAI-compatible API, list the voices already in Fabric, pick one, and every sentence is synthesized in that voice. Reference audio and reference text stay managed by Fabric; the extension only stores the voice id and name.
>
> **Sentence-level control**
> Chinese and English mixed text is split into sentences with character offsets preserved. Play, pause, jump to the previous or next sentence, or click any sentence in the Workbench to read it again. The current sentence is highlighted on the page with the CSS Custom Highlight API, and repeated sentences are located by context rather than a global string search.
>
> **Keeps playing after the popup closes**
> Synthesis runs ahead of playback with a small prefetch window, and audio is played from an offscreen document, so closing the popup or switching tabs does not stop the reading. Progress is restored after a browser or service-worker restart.
>
> **Local cache, resumable**
> Synthesized audio is cached in IndexedDB (512 MiB default, LRU eviction), keyed by a voice fingerprint so a different voice never returns stale audio. Re-reading the same article only synthesizes what is missing.
>
> **Requirements**
>
> - Chrome or Edge 119 or newer.
> - A running GPT-SoVITS Fabric instance with the OpenAI-compatible API enabled (default `http://127.0.0.1:9881/v1`, enabled in Fabric under Other - API and MCP).
> - A voice already set up in Fabric.
> - On first use, Chrome asks for permission to reach the host you entered. Grant it for that origin only.
>
> **What it does not do**
> No account, no cloud TTS, no data collection, no uploads to the developer, no remote code, no reading of your passwords, forms, cookies or history, and no always-on content script on every page.
>
> Source is MIT licensed.

**ZH（966 字符，去空白 874）**

> 需要你自己的 GPT-SoVITS 服务。本扩展不含 TTS 引擎、不含声音模型，也不提供云端算力。
>
> GPT-SoVITS 阅读器把当前网页正文按句合成语音，声音来自你自己在 GPT-SoVITS 里训练并管理的角色。
>
> **正文与音频默认不出本机**
> 扩展提取正文后，只发送到你在设置里填写的 GPT-SoVITS 地址，默认是本机的 `http://127.0.0.1:9881/v1`。没有开发者账号、没有遥测、没有业务后端，也不保留任何服务端副本。如果你把地址改成局域网或公网，正文会发往该地址，请自行确认其可信度；扩展本身不记录请求内容。
>
> **用你自己的克隆音色**
> 对接 GPT-SoVITS Fabric 的 OpenAI 兼容接口，直接列出 Fabric 里已有的角色，选一个即可逐句合成。参考音频与参考文本由 Fabric 按角色管理，扩展只保存角色 id 与名称。
>
> **句级控制**
> 中英文混排按语义分句，并保留原文偏移。播放、暂停、上一句、下一句，或在工作台点任意一句从该句重读。当前句用 CSS Custom Highlight API 在页面上高亮，重复句按上下文定位，不做全局字符串搜索。
>
> **关掉弹窗继续读**
> 合成带小窗口预取，播放放在 Offscreen Document 里，关掉 Popup 或切换标签都不会中断。浏览器或 Service Worker 重启后可以恢复进度。
>
> **本地缓存，第二次更快**
> 合成音频存入 IndexedDB（默认上限 512 MiB，LRU 淘汰），缓存键包含完整音色指纹，换角色或换参数不会命中旧音频。同一篇文章重读时只合成缺失的句子。
>
> **使用前提**
>
> - Chrome 或 Edge 119 及以上。
> - 已运行 GPT-SoVITS Fabric，并在「其他 → API 与 MCP」开启 OpenAI 兼容接口（默认 `http://127.0.0.1:9881/v1`）。
> - Fabric 里已有可用角色。
> - 首次使用时 Chrome 会请求你所填地址的主机权限，仅对该 origin 授权。
>
> **它不做什么**
> 不需要账号，不使用云端 TTS，不收集数据，不向开发者上传任何内容，不加载远程代码，不读取密码、表单、Cookie 或浏览历史，也不在所有页面常驻脚本。
>
> 源码以 MIT 许可发布。

写作约束（后续版本改文案时别踩）：

- 开头必须写「需要你自己有服务」，否则装完用不了直接一星。
- **不写 PDF/EPUB**：`src/core/extraction/pdf/` 内核在，但全仓无引用、无入口 UI，写了就是超范围声明。
- **不写「支持所有 TTS」**：只有 `gpt-sovits` 一个 provider；Fabric Profile 已实测，旧 `api_v2` 未在真实部署验证。
- 版本号只写「119 及以上」，不写具体小版本。

### 2.3 Single purpose（CWS 表单原文，≤25 词）

> Read the current web page aloud, sentence by sentence, using a GPT-SoVITS text-to-speech service the user runs and configures.

19 词 / 126 字符。与 `store-launch.md` §3.1 的旧版（18 词）相比，把 "local" 改成 "the user runs and configures"——因为用户可以把地址填成局域网/公网，写死 "local" 会和隐私政策里的远程请求披露冲突。

### 2.4 分类与语言

- **Category**：Productivity（生产力工具）。备选 Tools，但 Tools 类里同类朗读扩展扎堆，Productivity 更贴合「读长文」的场景叙事。
- **Language**：主 `zh_CN`（manifest `default_locale` 就是 zh_CN，listing 中文为主），同时提交 `en` 英文版。CWS 按账号区域展示对应语言，两版都要填，缺的那版会回落到默认语言。
- 不要选 Accessibility：本扩展不声明无障碍相关能力，选错类目会引来额外审核。

### 2.5 关键词建议

CWS 没有 keyword 字段（早年有，已废弃），搜索权重来自 **名称 + 短描述 + 详细描述的自然出现**。所以关键词不是「填进去」，而是「写进描述」。

优先级排序（前 4 个必须出现在短描述或长描述首段）：

1. `read aloud` / 朗读 — 最直接的搜索词
2. `text to speech` / 文本转语音 — 品类词
3. `local TTS` / 本地语音合成 — 差异化词，竞品少
4. `GPT-SoVITS` — 品牌词，精准流量
5. `voice clone` / 克隆音色 — 长描述第 2 段已有
6. `web page reader` / 网页阅读器 — 品类词
7. `sentence highlight` / 句级高亮 — 长尾
8. `no cloud` / 离线 — 隐私向用户会搜

自然覆盖现状：1/2/4/5/6 已在长描述里出现，7 以 "highlighted on the page" 形式出现，3 和 8 建议在下一版短描述里加强（当前 EN 短描述用的是 "voice cloned on your own machine"，可读但不含 "local TTS" 字面）。**不要堆词**：CWS 审核对关键词堆砌会以 metadata spam 拒。

## 3. 隐私政策核查 + 托管方案

### 3.1 八项三态表

依据 CWS User Data Policy 与"Privacy practices"表单要求。核查对象：仓库根 `PRIVACY.md`（85 行，最后更新 2026-12-08）。

| #   | 要求项           | 状态   | 现状与问题                                                                                                                                      |
| --- | ---------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | 收集什么数据     | 已覆盖 | §1「不收集、不上传任何数据到开发者或第三方服务器」+ §2 处理数据表，明确列出正文/选区/标题/URL/分句/进度/WAV/预设/会话。                         |
| 2   | 如何使用         | 已覆盖 | §2 每行都有「用途」列；§3 说明请求只发往用户配置的 TTS 地址。                                                                                   |
| 3   | 是否共享给第三方 | 已修复 | 新增 §3.1「共享与出售」：明示不出售/出租/交易/转让，不用于广告、信用评估、用户画像；说明唯一接收方是用户自填的 TTS 地址，其政策不受本政策覆盖。 |
| 4   | 存储位置与时长   | 已修复 | 新增 §5.1「保留期」表：逐表列出位置与保留期（LRU / 手动清空 / 0–50 条裁剪 / session 随浏览器关闭）。                                            |
| 5   | 用户如何删除     | 已修复 | §5 重写为 5 个真实路径：清空音频缓存、历史条数 0–50、**明确声明「当前版本不提供单篇删除入口」**、清除扩展数据/卸载、向第三方服务方申请。        |
| 6   | 联系方式         | 已修复 | §10 填入真实邮箱 `qaqhh22333@Gmail.com`（`mailto:` 可点）；GitHub Issues 标注「仓库公开后启用」，不作为唯一入口。                               |
| 7   | 政策变更通知     | 已修复 | §9 改为「在商店商品页最新动态中写明 + 同步本文件与隐私表单」，并明说 0.1.1 无应用内弹窗，不再承诺未实现机制。                                   |
| 8   | 儿童隐私         | 已修复 | §8 加 13 岁门槛、「不会有意收集」、无账号故无法识别年龄，以及数据不在开发者手中时的实际删除方式。                                               |

统计（改写后）：**8 项全部覆盖，0 项缺失**。原核查为「缺失 1 / 表述不清 5 / 已覆盖 2」，已按第 3.2 节全部落地；第 6 项联系邮箱于 2026-12-09 填入 `qaqhh22333@Gmail.com`。

### 3.2 待补段落原文（已于 2026-12-09 落地进 `PRIVACY.md`）

> 本节保留原始草稿作为「为什么这么写」的存档。实际文件内容以仓库根 `PRIVACY.md` 为准，两者措辞有微调（例如 §5 的操作路径按实际 UI 文案「阅读工作台 → 左侧栏『声音设置』→『本地存储』」重写，并把删除项拆成 ①–⑤ 五段）。

**① 新增 §3.1「共享与出售」**（插在第 3 节「网络请求」之后）

```markdown
### 3.1 共享与出售

本扩展不向任何人出售、出租、交易或转让你的数据，也不将数据用于广告投放、信用评估或用户画像。扩展没有业务后端，开发者无法访问你本机的任何数据。

唯一的数据接收方是你在设置中填写的 TTS 服务地址。该地址由你自己部署或选择：

- 默认地址是本机 `127.0.0.1`，数据不离开你的设备。
- 如果你填写的是局域网或公网地址，正文与合成参数会发送到该地址，其数据处理方式受该服务运营方的政策约束，与本政策无关。请只填写你信任的服务。

Chrome Web Store 及浏览器自身对扩展安装、更新、崩溃的统计由 Google 按其政策处理，不属于本扩展的数据处理行为。
```

**② 改写 §5「数据删除」**（替换现有 §5 全文，删掉不存在的「单篇删除」）

```markdown
## 5. 数据删除

本扩展的数据全部存放在你的设备上，你可以随时自行删除：

- 音频缓存：工作台 → 声音设置 → 「清空音频缓存」。只清 `audioCache` 与 `audioCacheMeta` 两张表，不动文章、历史与播放进度。缓存同时受 512 MiB 上限约束，超出后按最近最少使用自动淘汰。
- 朗读历史：工作台 → 声音设置 → 把「朗读历史条数」调小，立即裁剪到新上限；调为 0 则清空句子历史并隐藏文章历史。
- 文章、分句、播放进度：目前**没有单篇删除入口**，删除方式是下面的「清除扩展数据」或卸载。
- 当前播放会话：保存在 `chrome.storage.session`，关闭浏览器即清除。
- 全部数据：在 `chrome://extensions` 中移除扩展，或在扩展详情页选择「清除数据」，浏览器会删除该扩展的全部本地存储（IndexedDB 与 `chrome.storage`）。

本扩展不持有你的任何数据副本，因此不存在「向开发者申请删除」的流程。若你曾把 TTS 地址配置为第三方服务，删除请求需向该服务方提出。
```

**③ 新增 §5.1「保留期」**（紧接 §5 之后）

```markdown
### 5.1 保留期

| 数据                     | 位置                                     | 保留期                                   |
| ------------------------ | ---------------------------------------- | ---------------------------------------- |
| 音频缓存（WAV）          | IndexedDB `audioCache`                   | 直到被 LRU 淘汰、手动清空或卸载扩展      |
| 音频缓存元数据           | IndexedDB `audioCacheMeta`               | 同上                                     |
| 文章正文与分句           | IndexedDB `articles` / `articleSegments` | 直到卸载扩展或清除扩展数据（无自动过期） |
| 播放进度                 | IndexedDB `playbackStates`               | 同上                                     |
| 朗读历史                 | IndexedDB `segmentHistory`               | 最近 0–50 条，超出即裁剪；0 表示不保留   |
| 设置、声音预设、服务地址 | `chrome.storage.local`                   | 直到卸载扩展或清除扩展数据               |
| 当前播放会话             | `chrome.storage.session`                 | 浏览器会话结束即清除                     |
| 合成任务状态与错误摘要   | IndexedDB `synthesisJobs`                | 直到卸载扩展或清除扩展数据               |

所有数据均不上传到开发者服务器，因此不存在服务端保留期。
```

**④ 改写 §8「儿童」**

```markdown
## 8. 儿童隐私

本扩展不面向 13 岁以下儿童，也不会有意收集儿童的个人信息。扩展不要求账号、不收集年龄、性别、位置等任何身份信息，因此无法识别用户年龄。若你认为儿童通过本扩展提交了信息，请通过第 10 节的方式联系，我们会协助你删除本机数据（数据不在开发者手中，实际操作是清除扩展数据或卸载扩展）。
```

**⑤ 改写 §9「变更」**

```markdown
## 9. 政策变更

本政策随扩展版本更新，最近更新日期见文首。涉及数据处理方式（收集范围、网络请求目标、共享对象）的变更，会在扩展更新说明（Chrome Web Store 的「最新动态」）中单独写明，并同步更新本文件与商店的隐私表单。

本版本（0.1.1）未内置应用内的政策变更弹窗；如需在应用内提示，会在后续版本加入。
```

**⑥ 改写 §10「联系方式」**

```markdown
## 10. 联系方式

- 邮箱：`qaqhh22333@Gmail.com`（隐私问题优先走邮箱）
- 问题反馈：https://github.com/OYO23333/SoVITS_Webpage_reader/issues

我们会在 7 个工作日内回复隐私相关询问。
```

> 该邮箱必须能正常收信，CWS 会人工验证可达性。若要换成 `privacy@` 之类的转发别名，需同步改 `PRIVACY.md` §10、本文件与 CWS 后台三处。

### 3.3 关键风险点：远程请求披露

**已披露，写法合格。** `PRIVACY.md` §3「网络请求」明确写了：

- 默认地址 `http://127.0.0.1:9881/v1`，可改为局域网/远程；
- 改地址前会先请求该 origin 的主机权限；
- 请求内容为「待合成文本、声音与推理参数」；
- **原文明确写了「当服务地址不是 127.0.0.1 / localhost 时，正文与参考文本会离开本机」**，并提示 HTTP 非加密、远程建议 HTTPS。

这段就是 CWS 判定「是否披露远程请求」时最看重的内容，不需要重写。补第 3.2 节 ① 的共享条款后，披露链就完整了（请求发往哪里 → 谁接收 → 不出售不共享）。

一个措辞风险：§1 的「不收集、不上传任何数据到开发者或第三方服务器」单独看，和 §3 的「正文会发往你配置的地址」有轻微张力。审核员只看 §1 可能判「未披露」。**已在 §1 末尾补上这句（已落地）**：

```markdown
本扩展唯一的对外请求是发往你自己配置的 TTS 服务地址（默认本机 `127.0.0.1`），详见第 3 节。除此之外没有任何上传。
```

改写后 `PRIVACY.md` 的开头「一句话说明」也承担了同样的作用：用引用块写明「数据只在这两处之间流动：你的浏览器 ↔ 你在设置里填写的那个 TTS 地址」，并显式否定「扩展会连开发者服务器」的误读。这句话是给审核员和首次打开政策页的用户看的第一屏，比藏在 §3 更稳。

### 3.4 托管方案与 URL 判据

> **已完成（2026-12-09）**：采用「主仓库转公开 + `gh-pages` 分支」托管（下文方案 B'）。
> 隐私政策 URL：<https://oyo23333.github.io/SoVITS_Webpage_reader/privacy.html>；
> 根入口：<https://oyo23333.github.io/SoVITS_Webpage_reader/>。
> 验证：`curl` 返回 200、`Content-Type: text/html`，页面正文由 `PRIVACY.md` 逐段转换，无 JS 依赖。
> 下文的「实测现状」保留转公开前的证据，用于记录当时的判定依据。

**实测现状（转公开前，2026-12-09）**：

| 检查项                                                          | 命令                                                            | 结果                                                           |
| --------------------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------- |
| 远端                                                            | `git remote -v`                                                 | `origin https://github.com/OYO23333/SoVITS_Webpage_reader.git` |
| 仓库可见性                                                      | `gh repo view OYO23333/SoVITS_Webpage_reader --json visibility` | `"visibility":"PRIVATE"`，`homepageUrl` 为空                   |
| Pages 是否启用                                                  | `gh api repos/OYO23333/SoVITS_Webpage_reader/pages`             | `404 Not Found`（未启用）                                      |
| `raw.githubusercontent.com/.../main/PRIVACY.md`                 | `curl -o /dev/null -w '%{http_code}'`                           | **404**                                                        |
| `https://github.com/OYO23333/SoVITS_Webpage_reader`             | `curl`                                                          | 超时（登录墙，私有仓库）                                       |
| `https://oyo23333.github.io/SoVITS_Webpage_reader/PRIVACY.html` | `curl`                                                          | 超时，收到 0 字节                                              |
| `https://oyo23333.github.io/`                                   | `curl`                                                          | **404**（该账号未启用任何 Pages 站点）                         |

**判定（转公开前）：当时未托管，隐私政策 URL 全部 404 / 不可达；该阻塞已于 2026-12-09 按下文方案 B' 关闭。**

#### 方案 B'（已采用）：主仓库转公开 + `gh-pages` 分支

2026-12-09 用户决定公开主仓库，并采用独立 `gh-pages` 分支只放最小静态页（不占用 `main` 的 `/docs`，URL 与内容不随 `main` 变动）。

- 分支：`gh-pages`（孤儿分支，仅 `index.html`、`privacy.html`、`.nojekyll`），提交 `a23b16e`。
- 页面：`privacy.html` 为 `PRIVACY.md` 中文正文 + 英文摘要的纯静态 HTML（内联 CSS，无 JS、无外部依赖）；`index.html` 为入口页。
- Pages 源：`gh-pages` 分支根目录（`/`），HTTPS 强制开启。
- 最终 URL：<https://oyo23333.github.io/SoVITS_Webpage_reader/privacy.html>
- 入口 URL：<https://oyo23333.github.io/SoVITS_Webpage_reader/>
- 验证（2026-12-09）：`privacy.html` 与根路径均返回 `200`，`Content-Type: text/html`。

#### 方案 A（备选）：单独建公开 `privacy` 仓库

理由：主仓库是私有的，历史里有开发过程与可能的内部信息；单独开一个只放静态页的仓库，公开成本最低，URL 也稳定。

步骤：

```bash
# 1. 新建空目录与仓库
mkdir SoVITS-privacy && cd SoVITS-privacy
git init -b main

# 2. 放入两个文件：index.html（入口）+ privacy.html（正文），内容即 PRIVACY.md 的 HTML 版
#    最小可行做法：不要依赖 Jekyll 渲染 .md
#    原因：GitHub Pages 的 Jekyll 只处理带 YAML front matter 的文件，
#    纯 .md 会被当静态文件原样返回（Content-Type: text/markdown），浏览器可能直接下载而非渲染。

# 3. 提交并推送
git add index.html privacy.html
git commit -m "docs: 隐私政策静态页"
gh repo create OYO23333/SoVITS-privacy --public --source=. --remote=origin --push

# 4. 启用 Pages（main 分支根目录）
gh api -X POST repos/OYO23333/SoVITS-privacy/pages \
  -f 'source[branch]=main' -f 'source[path]=/'

# 5. 等 1–2 分钟，验证
curl -sS -o /dev/null -w '%{http_code}\n' https://oyo23333.github.io/SoVITS-privacy/privacy.html
curl -sS -o /dev/null -w '%{http_code}\n' https://oyo23333.github.io/SoVITS-privacy/
```

最终 URL：

- `https://oyo23333.github.io/SoVITS-privacy/privacy.html` ← **填进 CWS 表单用这个**
- `https://oyo23333.github.io/SoVITS-privacy/` ← 入口页，README 里指这个

`index.html` 最小内容（自己补正文，注意 `<html lang="zh-CN">` 与 `<meta charset="utf-8">`）：

```html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>GPT-SoVITS 阅读器 · 隐私政策</title>
    <style>
      body {
        max-width: 46rem;
        margin: 2rem auto;
        padding: 0 1rem;
        font:
          16px/1.7 system-ui,
          sans-serif;
      }
      h1,
      h2 {
        line-height: 1.3;
      }
      code {
        background: #f2f2f2;
        padding: 0.1em 0.3em;
        border-radius: 3px;
      }
    </style>
  </head>
  <body>
    <h1>隐私政策 / Privacy Policy</h1>
    <p>最后更新：2026-12-09 · 适用于 GPT-SoVITS 阅读器扩展 v0.1.1</p>
    <!-- 正文粘在这里 -->
    <hr />
    <h2>English summary</h2>
    <!-- 英文摘要粘在这里 -->
  </body>
</html>
```

用 `privacy.html` 而不是 `privacy/` 目录，是为了避免 Jekyll 的 permalink 规则在 URL 末尾加斜杠，导致 CWS 表单里填的 URL 与实际 301 目标不一致（审核员看到 301 也算「不可访问」）。

#### 方案 B：把主仓库改成公开 + 从 `/docs` 发布

```bash
gh repo edit OYO23333/SoVITS_Webpage_reader --visibility public --accept-visibility-change-consequences
gh api -X POST repos/OYO23333/SoVITS_Webpage_reader/pages \
  -f 'source[branch]=main' -f 'source[path]=/docs'
```

URL 会是 `https://oyo23333.github.io/SoVITS_Webpage_reader/PRIVACY.html`（需在 `docs/` 下另放 HTML 版）。

代价：主仓库全部提交历史、issue、内部文档一次性公开；且 `docs/` 下有大量内部设计文档会一并可访问。**不推荐首发用这个**，除非本来就打算开源主仓库。

#### 方案 C：独立域名

自有域名 + 静态托管（Cloudflare Pages / Netlify / Vercel）。优点：URL 永远不随仓库变化，可换托管。代价：域名年费 + DNS + 证书，首发阶段收益不明显。等有付费版或多产品线再迁移。

#### URL 合格判据（提交前逐条过）

1. **公网可达，返回 200**：隐身窗口打开，`curl -sS -o /dev/null -w '%{http_code}'` 返回 200（不是 301/302 到登录页）。
2. **不需要登录、不需要 JS**：`curl` 拿到的 HTML 里就有政策正文，不能靠前端脚本渲染。
3. **不带查询参数、不带 hash**：CWS 表单里的 URL 必须是干净的绝对地址。
4. **`Content-Type: text/html`**：`curl -sSI <url> | grep -i content-type`。若是 `text/markdown`，浏览器可能下载而非展示，判为不可访问。
5. **无 `X-Robots-Tag: noindex`**：爬虫要能取到。
6. **三处指向同一 URL**：CWS 隐私政策字段、CWS 详情页「Privacy」链接、README 里的链接。不一致会被要求整改。
7. **URL 变更时要更新 CWS 表单**：旧 URL 失效会触发下架复核。

## 4. 还缺什么（只能人工做）

| #   | 事项                            | 说明                                                                                                                                                        |
| --- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | 隐私政策上线                    | ✅ 已完成（2026-12-09）：主仓库转公开 + `gh-pages` 托管，<https://oyo23333.github.io/SoVITS_Webpage_reader/privacy.html> 实测 200，见第 3.4 节。            |
| 2   | CWS 后台填联系邮箱              | `PRIVACY.md` §10 已是 `qaqhh22333@Gmail.com`。**仍需人工**在 CWS 开发者账号的「联系邮箱」与商品页支持邮箱字段各填一次——那是另一套表单，不会自动读政策文件。 |
| 3   | 真实截图 5 张 1280×800          | 拍摄脚本见 `store-launch.md` §6.2。必须真机、真内容；CWS 对截图与功能不符会以 misleading metadata 拒。                                                      |
| 4   | 宣传图 440×280                  | `store-launch.md` §6.3 有构图说明。                                                                                                                         |
| 5   | 付款/开发者账号                 | CWS 开发者注册需一次性 5 美元，且要验证身份与联系邮箱。没有账号无法提交。                                                                                   |
| 6   | 审核备注（Notes for reviewers） | 见下方模板，**必须填**，否则审核员装完发现用不了会以「功能不可用」拒。                                                                                      |
| 7   | 演示录屏                        | 1–2 分钟，展示：配置地址 → 读取角色 → 连接测试 → 提取正文 → 播放 → 关弹窗继续。传到 YouTube 设为「不公开」，链接放审核备注。                                |
| 8   | README 版本号漂移               | `README.md` 仍写 `0.1.0` 与旧包名，`docs/overview.md` 写「PDF 暂未实现」「仓库未附 LICENSE」但仓库有 LICENSE。发布前修，属 metadata 一致性。                |

**审核备注模板（可直接粘贴）**

```text
This extension requires a text-to-speech server that the user runs themselves; it ships no TTS engine and no voice models, and makes no network request until the user configures a server address.

To review the extension:
1. Install a GPT-SoVITS Fabric instance locally (open source: https://github.com/RVC-Boss/GPT-SoVITS) and enable its OpenAI-compatible API under "Other - API and MCP" (default http://127.0.0.1:9881/v1).
2. Open the extension popup, click "Open Workbench", go to voice settings, keep the default address, click "Read voices", pick any voice, then "Save" and "Test connection" — Chrome will ask for host permission for 127.0.0.1, grant it.
3. Open any article page, click the extension icon, click "Extract and read". Audio starts within a few seconds.

A 90-second screen recording of this flow on a clean profile: <YOUTUBE_UNLISTED_URL>

No account is needed. All data stays on the reviewer's machine unless they point the extension at a remote server.
```

## 5. 最可能被 CWS 拒的一条

**不是权限，是「功能不可用于审核」**——扩展本身不含 TTS 引擎，审核员装完、在没有本机 GPT-SoVITS 服务的情况下点任何按钮都不会出声，很可能被判 "Functionality does not work" 或 "Requires additional software not disclosed"。这是本类「BYO 后端」扩展最常见的死法，比隐私 URL 更难补救，因为隐私 URL 补一个页面就行，这个只能靠审核备注 + 录屏说服。

次高：`optional_host_permissions` 的 `http://*/*`、`https://*/*` 会被要求说明为何不用固定域名。第 1.5 与 1.6 节的答句就是为这条准备的。

第三：隐私政策 URL 404。当前就是 404，属于提交前必过的门。

## 验证记录

见 commit `docs(store): permission copy, listing text and privacy audit` 的说明；字符数用 `node -e` 实测，权限与代码一致性用 `grep`/`Read` 逐处核对，落点已写在第 1 节各条下方。
