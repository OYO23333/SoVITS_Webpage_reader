# Chrome Web Store 上架执行书（Part 4）

> 适用版本：0.1.1（`package.json:3`）。基线证据：`docs/product/test-baseline.md`（R1）；权限原文：`wxt.config.ts:19-55`。
> 本文是上架执行清单，不表示商店材料已经提交。所有“现状”以 R1 的 2026-12-09 核查为准。

## 1. 上架前置门禁

阻塞级别：**P0** = 不解决无法提交/必被拒；**P1** = 可提交但发布一致性或法律风险不可接受；**P2** = 建议在公开前完成。

| #   | 项                          | 现状                                                                                                                                                  | 负责人动作                                                                                                                                         | 阻塞级别 | 完成判据                                                                                                                             |
| --- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | 公开可访问的隐私政策 URL    | 已完成：2026-12-09 主仓库转公开，`gh-pages` 分支托管静态页，<https://oyo23333.github.io/SoVITS_Webpage_reader/privacy.html> 实测 200（无登录、无 JS） | 无需动作；CWS 后台隐私政策字段填上述 URL，README 顶部已加链接。[落点: `README.md:5-7`]                                                             | 已关闭   | 无登录、无 Cookie 的隐身窗口可打开该 URL；CWS 表单 URL 与页面标题一致；返回 200。                                                    |
| 2   | 商店截图                    | 0 张 1280×800 截图；`docs/testing-and-release.md:163,190` 明确列为待办                                                                                | 按第 6 节脚本拍摄 5 张，逐张检查文字可读、无真实个人数据。[动作: 用干净 profile + mock 或自建文章拍摄]                                             | P1       | 5 张均为 1280×800 PNG，无浏览器书签栏、无邮箱/真实姓名、无开发版 `localhost:3000` 标记。                                             |
| 3   | Single purpose 声明         | CWS 后台未填；当前 manifest `description` 是中文功能句（`wxt.config.ts:21`）                                                                          | 填第 3 节英文一句（≤25 词）。[动作: CWS「Privacy practices」Single purpose 字段]                                                                   | P0       | 声明与扩展实际功能一一对应；不出现“PDF/EPUB”等尚未发布能力。                                                                         |
| 4   | 逐条权限理由                | manifest 已有 4 个 permissions + optional host（`wxt.config.ts:34-35`），后台未填逐条理由                                                             | 填第 2 节英文原文，每条 1~2 句。[动作: CWS「Permission justification」逐项粘贴]                                                                    | P0       | 每个权限都有“为什么不能更窄”的解释；与代码实际调用一致。                                                                             |
| 5   | CWS 联系邮箱                | `PRIVACY.md` §10（152-157 行）已填 `qaqhh22333@Gmail.com`；GitHub Issues 标注「仓库公开后启用」，不作唯一入口                                         | 在 CWS 开发者账号「联系邮箱」与商品页支持邮箱字段各填一次（另一套表单，不自动读政策文件）。[动作: 人工填后台 + 从外部邮箱发信验证可达]             | P0       | 从外部邮箱发信，24 小时内可收到人工回复或自动确认；CWS 后台两处字段都已填写。                                                        |
| 6   | 数据使用披露表单            | CWS「Data usage」未填；`PRIVACY.md` §1/§2/§4（16-22、24-38、64-74 行）已有素材                                                                        | 按第 3.2 节填写：不收集、不出售；说明 optional host 与正文发往用户配置的 TTS 地址。[动作: CWS Privacy practices 表单]                              | P0       | 表单勾选与隐私政策逐条一致；没有“no remote requests”这类与代码矛盾的绝对表述。                                                       |
| 7   | 第三方声明补 scheduler      | `THIRD_PARTY_NOTICES.md:14-20` 只列 readability/dexie/react/react-dom/zustand；`pnpm-lock.yaml:2562` 有 `scheduler@0.28.0`                            | 在运行时依赖表补一行 scheduler 0.28.0（MIT，Meta），并核对发布包实际依赖。[动作: 编辑 `THIRD_PARTY_NOTICES.md:14-20`，重跑 `pnpm release:package`] | P1       | 发布 ZIP 内许可文件包含 scheduler；`notices:sync` 后无遗漏告警。                                                                     |
| 8   | README 版本/测试数漂移      | `README.md:16,22` 写 `0.1.0`；`README.md:89` 写“28 文件 142 项”；实际 `package.json:3` 为 0.1.1，R1 基线 29/156                                       | 改下载文件名与校验文件名；更新测试计数。[动作: `README.md:16,22,89`]                                                                               | P1       | README 中版本与 Release 资产名一致；测试数与 `docs/product/test-baseline.md:9-10` 一致。                                             |
| 9   | 440×280 宣传图              | 未制作                                                                                                                                                | 按第 6 节构图制作。[动作: 设计源文件 + PNG 导出]                                                                                                   | P1       | 440×280 PNG，主体在安全区内，无小字依赖；与 128 图标视觉一致。                                                                       |
| 10  | 商店详细描述                | 文案已完成：[store-assets.md §2](store-assets.md#2-listing-文案)（短描述中英、长描述中英 406 词 / 966 字符、Single purpose、分类、关键词）            | 直接粘贴后台；后续版本改文案时先读 store-assets.md 的「写作约束」。[动作: CWS 后台 Listing]                                                        | P2       | 短描述 ≤132 字符（实测 120 / 42）；长描述不承诺未实现功能（不写 PDF/EPUB、不写「支持所有 TTS」），明确需本机 Fabric 与 Chrome 119+。 |
| 11  | 最低 Chrome 版本同步（119） | **已完成**：`wxt.config.ts:25` `minimum_chrome_version: "119"`，构建产物 manifest 同为 119；文案统一写「119 及以上」                                  | 无需动作；v0.2 若再调下限，同步改 `wxt.config.ts`、构建产物、README、商店描述四处。[动作: 版本发布清单保留此项]                                    | 已关闭   | 商店描述、`wxt.config.ts`、构建产物 manifest、README 四处最低版本一致为 119。                                                        |

**门禁结论：**P0 共 4 项（3/4/5/6），全部完成前不提交审核；第 1 项（隐私政策 URL）已关闭；P1 共 4 项（第 2/7/8/9 项），公开前完成；P2 第 10 项文案已完成；第 11 项已关闭。[落点: 本文 checklist]

## 2. 权限理由（英文原文 + 中文对照）

> **文案正本已移到 [store-assets.md §1](store-assets.md#1-权限理由英文原文--中文对照)**（含逐条代码落点与审核追问备用答句）。本节保留早期草稿作对照，提交时用 store-assets.md 那一版。

逐条对应 `wxt.config.ts:34-35`。CWS 审核关注“是否最小权限、是否与功能直接相关”，不要写“为了以后扩展”。

**storage**

> Stores reader settings, extracted article text, playback progress, and generated audio locally so reading can resume after the browser or service worker restarts. This is the minimum permission for the extension's local-first cache and session recovery; no server-side account or sync is used.

中文：在本机保存设置、正文、播放进度与音频，用于浏览器或 Service Worker 重启后续播；这是本地缓存与会话恢复的最小权限，不使用账号或云同步。[落点: `wxt.config.ts:34`]

**activeTab**

> Grants temporary access to the page the user explicitly acts on when clicking the extension button, so the article text can be extracted. It does not grant persistent access to browsing history or unrelated tabs.

中文：仅在用户点击扩展按钮时临时访问当前页以提取正文，不持久访问历史记录或其他标签页。[落点: `wxt.config.ts:34`；`src/entrypoints/popup/`]

**scripting**

> Injects the reader content script into the page the user chose, to extract article text and highlight the sentence currently being read. Injection is triggered by the user's action, not by background browsing.

中文：向用户选择的页面注入阅读内容脚本，用于提取正文并高亮当前朗读句；注入由用户动作触发，不后台扫描网页。[落点: `wxt.config.ts:34`；`src/entrypoints/reader.ts`]

**offscreen**

> Creates a hidden offscreen document to play generated audio after the popup closes, so playback can continue in the background. Chrome requires this permission for audio playback outside a visible extension page.

中文：创建隐藏的 offscreen 文档，在 Popup 关闭后继续播放音频；Chrome 要求该权限才能在可见扩展页之外播放。[落点: `wxt.config.ts:34`；`src/entrypoints/offscreen/`]

**optional_host_permissions (`http://*/*`, `https://*/*`)**

> Requests access only to the TTS server origin the user configures in settings, including localhost. No host access is granted at install time; each origin is requested at runtime and can be revoked by the user.

中文：仅请求用户在设置中配置的 TTS 服务 origin（含 localhost）；安装时不授予任何主机访问，运行时逐 origin 申请，用户可撤销。[落点: `wxt.config.ts:35`；`src/services/settings/` 的 `chrome.permissions.request`]

> 说明：本地 `127.0.0.1` 同样通过运行时主机权限申请，不写成“本机无需权限”，避免与代码行为不符。

## 3. Single purpose 与数据使用披露

### 3.1 Single purpose（英文，18 词）

> Read the current web page aloud, sentence by sentence, using a user-configured local GPT-SoVITS text-to-speech service.

中文：使用用户配置的本地 GPT-SoVITS 服务，把当前网页按句朗读出来。

> 若后续版本真的上线 PDF/EPUB，再改为“Read web pages, local PDFs, and EPUBs aloud…”；当前版本不得提前声明。[落点: CWS Single purpose 字段]

### 3.2 Data usage 表单填写要点

- **是否收集用户数据：否。**无账号、无遥测、无业务后端；不收集浏览历史、个人身份信息、位置、健康或财务数据。[落点: `PRIVACY.md:16-22`]
- **本地存储：是，但不属于“收集”。**正文、设置、播放进度、音频缓存写入本机 IndexedDB / `chrome.storage`；卸载扩展时由浏览器删除。各表保留期见 `PRIVACY.md` §5.1。[落点: `PRIVACY.md:24-38,114-128`]
- **网络请求：必须如实披露。**扩展把待合成文本发往用户配置的 TTS 地址；地址为本机 loopback 时不出本机，配置为局域网/公网地址时正文会发往该地址。[落点: `PRIVACY.md:40-51`；`src/providers/gpt-sovits/api-client.ts:120`]
- **optional host permissions 用途：**只用于访问用户填写的 TTS 服务 origin，逐 origin 授权，可撤销。[落点: `PRIVACY.md:64-74`；`wxt.config.ts:35`]
- **远程代码：无。**不加载远程脚本、不 eval；生产包无开发 CSP。[落点: `PRIVACY.md:130-132`；`.github/workflows/ci.yml:62-70`]
- **出售/共享：无。**独立条款见 `PRIVACY.md` §3.1「共享与出售」，明示不出售/出租/转让，不用于广告、信用评估、用户画像。[落点: `PRIVACY.md:53-62`]

> 表单与政策必须使用同一口径：不要写“完全不联网”，代码确实会向用户配置的 TTS 地址发请求；也不要写“收集正文”，因为扩展本身不落服务端日志。

## 4. 隐私政策托管方案

> **8 点核查结论、待补段落原文、实测 URL 状态与可执行托管步骤见 [store-assets.md §3](store-assets.md#3-隐私政策核查--托管方案)。** 本节保留方案对比；2026-12-09 已采用「主仓库转公开 + `gh-pages` 分支」落地，URL 与验证记录见 store-assets.md §3.4。

### 4.1 GitHub Pages vs 独立域名

| 方案                                  | 优点                                | 代价/风险                                                                                | 推荐                                                                                                                      |
| ------------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| GitHub Pages（公开仓库或 `gh-pages`） | 免费、HTTPS、版本可追溯、与源码同仓 | 仓库必须公开；公开会暴露历史与 issue（2026-12-09 已扫历史：无密钥，仅 1 条本机临时路径） | **已采用**：主仓库转公开 + `gh-pages` 分支只放静态页，URL `https://oyo23333.github.io/SoVITS_Webpage_reader/privacy.html` |
| 独立域名静态站                        | 品牌稳定、可换托管、可加联系页      | 域名与证书成本；需要持续维护                                                             | 有付费服务后再迁移                                                                                                        |
| CWS 内嵌/Google Docs                  | 上手快                              | 不受控、易失效、显得不正式                                                               | 不推荐                                                                                                                    |

**完成判据：**URL 在隐身窗口 200；页面无登录、无 JS 依赖；CWS 与 README 指向同一 URL。[状态: 2026-12-09 已完成，URL 见 store-assets.md §3.4]

### 4.2 必须包含的 8 个章节标题

1. **适用范围与运营者** — 说明本政策覆盖 GPT-SoVITS Reader 扩展及其本地页面。
2. **我们不收集什么** — 明确无账号、无遥测、无广告标识、无浏览历史上传。[落点: `PRIVACY.md:16-22`]
3. **数据在本机如何保存** — 正文、设置、进度、音频缓存的位置与保留期；卸载即删。[落点: `PRIVACY.md:24-38,114-128`]
4. **网络请求与可选主机权限** — 正文只发往用户配置的 TTS 地址；非 loopback 时离开本机；逐 origin 授权与撤销方式。[落点: `PRIVACY.md:40-51,64-74`]
5. **第三方服务与共享** — 无出售、无数据经纪商；TTS 服务由用户自行部署或选择，其数据处理受该服务方政策约束。[落点: `PRIVACY.md:53-62`]
6. **远程代码与权限** — 不加载远程代码；权限用途与最小化说明。[落点: `PRIVACY.md:130-132`]
7. **儿童隐私** — 不面向 13 岁以下儿童，不主动收集儿童数据。[落点: `PRIVACY.md:138-142`]
8. **政策变更与联系方式** — 变更通知方式；`qaqhh22333@Gmail.com` 为唯一有效入口，GitHub Issues 仓库公开后启用。[落点: `PRIVACY.md:144-157`]

**“数据不出本机”的准确写法：**“默认配置下，扩展只访问 `127.0.0.1` 上的本机 TTS 服务，正文不离开你的设备。若你把服务地址改为局域网或公网地址，正文会发送到你配置的该地址；扩展本身不保留服务端副本、不记录请求内容。”这样既表达本地优先，也不会被判定为“未披露远程请求”。

## 5. 协议与 Freemium 边界

### 5.1 MIT 保留的具体做法

- `LICENSE` 不动：MIT，版权行 `Copyright (c) 2026 OYO23333`。[落点: `LICENSE:1-3`]
- 发布包继续附带 `LICENSE` 与 `THIRD_PARTY_NOTICES.md`；`release:package` 已校验许可文件随包。[落点: `docs/testing-and-release.md:133`]
- 补 `scheduler@0.28.0`（MIT，Meta）到 `THIRD_PARTY_NOTICES.md:14-20`，并重新生成发布包。[动作: 编辑后 `pnpm release:package`]
- README 与商店描述不写“闭源”“源码不可用”；MIT 允许他人复制、修改、再分发，包括商业分发。

### 5.2 可以收费与不能收费的边界

**可以收费（服务侧）：**

- 云端 TTS 算力/托管推理（用户不想本机跑模型时）。
- 跨设备同步、托管存储、团队配置管理。
- 优先支持、定制音色/部署服务。

**不应收费（代码本体侧）：**

- 不把 MIT 代码本体包装成“付费才能用的闭源二进制”。MIT 法律上允许收费分发，但源码公开后可被自由再分发，收费二进制既不可执行也容易引发“假开源”争议。
- 不把现有免费功能突然锁进付费墙；已发布的 MIT 版本不能被追溯收回。

**README 写法（预留但不实现）：**

> “本项目以 MIT 发布，当前所有功能免费且完全本地运行。未来可能提供可选的托管/同步服务；扩展本体不会改为闭源，也不会收回已发布版本的 MIT 许可。”

不写“Pro 版即将上线”“免费版限 10 句”这类未落地承诺；不在 0.1.1 商店页出现付费字样。[落点: `README.md:76-83` 后续章节]

## 6. 商店素材清单

### 6.1 图标

- 128×128 PNG，已接入 manifest 与 `action.default_icon`（`wxt.config.ts:29-33,39-43`）。上架只需上传同一文件，不重新设计。[落点: `public/icons/icon-128.png`]

### 6.2 截图 1280×800（6 张，已产出）

统一要求：干净 Chrome profile；隐藏书签栏；使用自建示例文章或 mock TTS；不出现真实姓名、邮箱、内网地址；开发版不出现 `localhost:3000` 角标。

**实际产物在 [`docs/store/screenshots/`](../store/screenshots/)**，由 `scripts/capture-screenshots.mjs` 从真实构建产物自动截取（`node scripts/capture-screenshots.mjs`，可重复运行）。清单、卖点映射与重跑说明见该目录的 `README.md`。

| #   | 文件                       | 卖点                                 | 这张图实际展示了什么                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --- | -------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `01-floating-reading.png`  | 网页内浮层播控、句级点读、当前句高亮 | 真实长文页正文第 3 句底色 `#fde68a` 高亮；右下角浮层展开显示「正在阅读」、文章标题、状态「播放中」、当前句原文、时间 `0:00`、上一句/暂停/下一句/终止四键、「打开阅读工作台」。                                                                                                                                                                                                                                                        |
| 2   | `02-workbench.png`         | 双进度条（合成 vs 朗读）、可编辑分句 | 动作「开始朗读」「保存正文」「导入 PDF」「新建正文」；状态行「播放中」+「第 14 / 222 句」；进度条紫色填充约前 10 句、圆点游标落在第 14 句；左侧可编辑正文 8728 字，右侧分句列表第 14 项底色 `#eaf2e2` 高亮。                                                                                                                                                                                                                          |
| 3   | `03-provider-settings.png` | 本机 TTS 地址、Fabric 角色选择       | 接口类型「GPT-SoVITS Fabric（OpenAI 兼容，推荐）」、服务地址 `http://127.0.0.1:9881/v1`、请求超时 180；角色下拉「三处理-コユキ（role）」，列表来自本机 Fabric `GET /v1/audio/voices`。                                                                                                                                                                                                                                                |
| 4   | `04-pdf-reading.png`       | 本地 PDF 导入 + 逐句朗读（无上传）   | 真实走工作台「导入 PDF」入口：脚本内联生成 4 页文字 PDF（16,770 字节，Info 字典写 `/Title`），解析后标题输入框与顶栏都是 `Local-First Reading: Extracting Text from PDFs`；状态行「已导入《…》，可以开始朗读了。」；进度「播放中」+「第 3 / 115 句」、右侧「第 1 / 4 页」；右栏上方「跳到第 [ ] 页 / 共 4 页 / 跳转」；左侧正文 9896 字（PDF 文本层，段落已还原），右侧分句列表第 3 项底色 `#eaf2e2` 高亮，各分句前带 `P1` 页码徽标。 |
| 5   | `05-cache-panel.png`       | 本地缓存与存储上限可控               | 「本地存储」卡片：`音频缓存 525.6 KB / 512.00 MB`、「清空音频缓存」按钮、「历史记录条数（0–50）」= 20；上方可见「保存配置」「连接测试与试听」。                                                                                                                                                                                                                                                                                       |
| 6   | `06-history.png`           | 朗读历史、进度续播                   | 左栏「最近文章」1 项（「播放中 · 14 / 222 句」）；右栏「最近句子」5 条真实播放写入的句子（第 14/13/3/2/1 句），每条标注「缓存可用」。                                                                                                                                                                                                                                                                                                 |

> 第 4 张由原来的「朗读历史」改为 PDF 朗读，历史顺延为第 6 张（`06-history.png`，文件保留、内容不变）。PDF 这条链路已真实打通：`extract-article.ts` 有 PDF 分支、工作台有「导入 PDF」入口、pdf.js worker 与 cmaps 已进生产包；截图脚本对整篇正文做空白归一化后的逐字比对，正文不是网页正文的残留。
>
> 第 1 张原计划截 Popup，实际改为页面内浮层——浮层同时覆盖「网页正文 + 当前句高亮 + 播控」三个卖点，信息密度高于 Popup，且 Popup 单独一张只能展示两个按钮。
>
> **2026-12-09 合并页码定位后重跑**：`node scripts/capture-screenshots.mjs --skip-build` 通过；第 4 张新增「第 1 / 4 页」、跳页控件与 `P1` 徽标。其余图随真实播放推进出现数字漂移，已按实际截图更新：02 为第 14 / 222 句（就绪约 10 句）、06 为 14 / 222 与 5 条历史、05 缓存 525.6 KB。

### 6.3 宣传图 440×280

- 左侧 128 图标放大 + 产品名；右侧一句价值主张：“本地 GPT-SoVITS，逐句朗读网页”。
- 背景使用深色/浅色各一版，确保商店深浅主题下都可读；不放小字参数。[动作: 设计源文件导出 PNG]

### 6.4 描述文案

> **正本已移到 [store-assets.md §2](store-assets.md#2-listing-文案)**：短描述中英各一（实测 120 / 42 字符）、长描述中英全文（406 词 / 966 字符）、Single purpose、分类与关键词。本节旧草稿仅供对照，提交时用 store-assets.md。

**短描述（英文，≤132 字符）：**

> Read any web page aloud, sentence by sentence, with your own local GPT-SoVITS voice. No account, no cloud.

（112 字符，含空格。）

**长描述结构（3 段）：**

1. **功能**：一键提取正文；中英文分句；逐句播放/暂停/上下句；关闭 Popup 后后台播放；本地音频缓存与进度恢复；Workbench 编辑与点读。
2. **前置条件**：Chrome/Edge 150+（v0.2 起改为 119+，以发布时 manifest 为准）；本机运行 GPT-SoVITS Fabric（默认 `http://127.0.0.1:9881/v1`）；扩展不内置声音模型。
3. **隐私**：无账号、无遥测；正文只发往你配置的 TTS 地址；本地缓存可清除；MIT 开源。

> 不写“支持 PDF/EPUB”“支持所有 TTS”——当前未实现/未验证。[落点: 商店后台描述；`README.md:26-35,76-83`]

## 7. 冷启动策略（3 波）

### 波 1：AI 玩家圈

**渠道：**B站/YouTube 的 GPT-SoVITS 教程作者、GitHub awesome 列表、Reddit r/LocalLLaMA、中文 QQ/微信群。

**内容形态：**3~5 分钟实操视频 + 一条图文帖；视频从“装好的 Fabric”开始，演示网页朗读与音色切换。

**一句话钩子：**“你的 GPT-SoVITS 声音，现在可以读整个网页了。”

**发布物原文（B站/YouTube 标题）：**

> 把 GPT-SoVITS 装进 Chrome：网页逐句朗读，声音完全跑在本机

正文 3 句：

> 做了一个 Chrome 扩展，把当前网页按句切好，直接调用你本机的 GPT-SoVITS 合成。不需要账号，不上传正文到第三方，Popup 关了也能继续读。MIT 开源，装之前只需要 Chrome 150+ 和一个能用的 Fabric 地址。

首图要求：Chrome 页面 + 右下角浮层 + 本机 Fabric 设置页三拼，突出“本地”。

> **版本文案：** 以上为 **0.1.1 当前对外文案**（`Chrome 150+`）。v0.2 发布前必须把这两处 `Chrome 150+` 改成 `Chrome 119+`；代码未改前 manifest 仍是 150，不得提前对外宣称支持 119。

**Reddit r/LocalLLaMA 标题：**

> Show r/LocalLLaMA: a Chrome extension that reads web pages sentence-by-sentence through your local GPT-SoVITS

正文 3 句：

> It extracts the article, splits Chinese/English into sentences, and sends each sentence to your own GPT-SoVITS Fabric endpoint. Audio is cached locally and playback continues after the popup closes. MIT, no account, no telemetry; Chrome 150+ and a running Fabric instance are required.

首图要求：Workbench 分句列表截图，能看清本机地址与角色名（脱敏）。

> **版本文案：** 同上，`Chrome 150+` 是 0.1.1 旧文案；v0.2 发布前改为 `Chrome 119+`，与 manifest 同步。

**成功判据：**至少 2 位教程作者愿意试用并给出反馈；r/LocalLLaMA 帖子 48 小时内 ≥20 upvotes 或 ≥10 条实质评论；GitHub star +30。[动作: 私信模板 + 评论区答疑]

### 波 2：效率工具圈

**渠道：**少数派、V2EX、Product Hunt、Hacker News（Show HN）。

**内容形态：**长文/短帖 + 一张工作流图；强调“论文/长文阅读”而不是模型部署。

**一句话钩子：**“不盯屏幕，把长文变成你自己的声音。”

**少数派标题：**

> 我用一个 Chrome 扩展，让本机 GPT-SoVITS 读完了整篇论文

正文 3 句：

> 它不替你总结，也不上传 PDF，只把网页正文按句送进本机 TTS。适合校对、通勤前预听和眼睛疲劳时继续读。设置只有服务地址和角色两项，缓存和进度都在本地。

首图要求：Workbench 阅读界面 + 播放进度 + 句高亮。

**V2EX 标题：**

> [分享] 用本机 GPT-SoVITS 朗读网页和论文的 Chrome 扩展（MIT）

正文 3 句：

> 起因是长文看久了眼睛疼，想把已经跑起来的 GPT-SoVITS 接进浏览器。扩展只做提取、分句、缓存和播放，TTS 仍然是你自己的服务。无账号无遥测，欢迎拍砖。

首图要求：Popup 一键朗读 + 浮层播控。

**Product Hunt 标题：**

> GPT-SoVITS Reader — local, sentence-by-sentence TTS for any web page

**Show HN 标题原文：**

> Show HN: A Chrome extension that reads web pages with your local GPT-SoVITS voice

正文 3 句：

> It extracts the current article, segments it into sentences, and plays each one through a GPT-SoVITS Fabric endpoint you run yourself. Audio and progress stay in local IndexedDB, and playback survives closing the popup. MIT licensed; no account, analytics, or hosted backend.

首图要求：1280×800 Workbench 截图，避免营销大字。

**成功判据：**少数派/V2EX 至少 1 篇进入站内推荐或 ≥30 条收藏；PH 首日 ≥50 upvotes；HN 首页停留 ≥30 分钟或 ≥20 条评论。[动作: 发布后 24 小时集中答疑]

### 波 3：无障碍/学习圈

**渠道：**干眼症社群、英语精读社群。

**内容形态：**场景帖 + 简短使用清单；不强调“AI”，强调“少盯屏幕、逐句跟读”。

**一句话钩子：**“眼睛休息，耳朵继续读。”

**干眼症社群标题：**

> 不盯屏幕也能读完长文：用本机 TTS 把网页变成有声书

正文 3 句：

> 扩展把网页正文按句朗读，遇到重点可以暂停、回上一句。声音来自你自己电脑上的 GPT-SoVITS，不经过第三方。适合眼睛干涩时继续处理长文，也适合睡前预听。

首图要求：浮层播控 + 文章页，界面字号偏大。

**英语精读社群标题：**

> 精读不用一直盯屏幕：逐句朗读 + 原文高亮

正文 3 句：

> 每句单独合成，可以反复听同一句，也可以在 Workbench 里改正文再读。中英文分句规则对论文和新闻都适用。所有音频缓存在本地，断网也能重听已生成的部分。

首图要求：Workbench 句列表 + 当前句高亮。

**成功判据：**每个社群 ≥10 次实质互动（提问/求安装）；收到 ≥3 条“眼睛/阅读场景”正向反馈；无“骚扰/广告”投诉。[动作: 社群规则确认后再发，避免违反版规]

## 8. 审核避坑（CWS 最常见 5 类拒审）

| #   | 拒审原因                | 本项目对应风险                                                                       | 预防动作                                                                                                                                                                             |
| --- | ----------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Remote code（远程代码） | 开发模式 CSP 放行 `localhost:3000`，若误传开发包会被判远程代码                       | 只上传 `pnpm build` 的 `.output/chrome-mv3`；CI 已断言生产 manifest 无开发 CSP、无 `host_permissions`（`.github/workflows/ci.yml:62-70`）。[落点: `docs/testing-and-release.md:133`] |
| 2   | 权限过宽                | `optional_host_permissions` 为 `http://*/*`、`https://*/*`，审核会问为何不是具体域名 | 用第 2 节理由说明“用户可配置任意 TTS 地址”；强调安装时不授予、运行时逐 origin 请求、可撤销。[落点: `wxt.config.ts:35`]                                                               |
| 3   | Single purpose 不清     | 扩展同时做提取、编辑、TTS 配置、播放、历史，容易被认为多用途                         | 用第 3.1 节一句统一所有文案；把“编辑/历史”描述为朗读工作流的辅助，不单列成独立用途。[落点: 商店描述]                                                                                 |
| 4   | 隐私政策缺失/不可访问   | 已关闭：2026-12-09 托管并验证 200（第 1 节第 1 项）                                  | 提交时确认 CWS 表单、README、商店描述三处同 URL；政策明确远程请求与 optional host。[落点: `PRIVACY.md`]                                                                              |
| 5   | Metadata 与实际功能不符 | README 仍写 0.1.0、28/142；若描述写 PDF/EPUB 会超范围                                | 修正 `README.md:16,22,89`；商店描述只写当前功能；版本号以 `package.json:3` 为唯一来源。[动作: 发布前 diff 检查]                                                                      |

**曾是最容易被拒的一条：隐私政策公开 URL 缺失/404。**它同时触发“隐私政策缺失”和“metadata 不可验证”。2026-12-09 已托管并验证 200，门禁 #1 关闭；提交时仍须确认 CWS 表单、README、商店描述三处指向同一 URL。[落点: checklist #1]

## 9. 发布节奏与回滚

### 9.1 首发灰度

1. **Unlisted 先发 20 人**：CWS 可见性设为 Unlisted，只给 20 位种子用户链接；收集安装失败、权限弹窗、真实 Fabric 兼容问题。[动作: CWS 发布设置]
2. **观察 3~7 天**：跟踪安装成功率、首句出声失败、SW 冷启动恢复；不在公开渠道放链接。
3. **转 Public**：P0/P1 门禁全绿、无阻塞缺陷后改可见性；同步发波 1 内容。[落点: 本文第 1、7 节]

### 9.2 版本号治理

- 唯一版本源：`package.json:3`（当前 0.1.1）；`wxt.config.ts:26-27` 明确不在 manifest 写死版本。
- README 漂移修正点：`README.md:16`、`README.md:22` 的 `0.1.0` 改为与 Release 资产一致的 `0.1.1`（或改为 `<version>` 占位并由发布脚本替换）；`README.md:89` 的“28 文件 142 项”改为 29/156。[动作: 发布前 grep `0.1.0` 与 `142`]
  - **2026-12-09 状态**：README 的测试数已随 v0.2 W1 同步为 **30 文件 176 项**（`README.md:101`），不再是本条写的 29/156；版本号 `0.1.0` 字样仍在安装步骤的文件名里，发布 0.2.0 时按本条规则一并替换。
- 发布前顺序：`pnpm compile && pnpm test && pnpm lint && pnpm format:check && pnpm build && pnpm release:package`；任一失败不提交商店。[落点: `docs/testing-and-release.md`]

### 9.3 回滚

- 保留上一版 ZIP、`.sha256`、`SHA256SUMS` 与商店包；CWS 不支持直接回退到低版本号，回滚方式是上传**更高 patch 版本**的上一版代码，或先下架问题版本。
- 灰度期发现问题：先把可见性改回 Unlisted/暂停发布，再发 patch；不删除 Release 资产，保留审计链。[动作: 发布记录表 + 资产归档]
- 数据兼容：PDF/EPUB 功能上线前不改变现有缓存键；若未来必须改键算法，单独升 `CACHE_VERSION` 并评估旧缓存失效，不在商店热修中夹带。[落点: `src/core/cache/cache-key.ts:7-9`]
