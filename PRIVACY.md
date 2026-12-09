# 隐私政策 / Privacy Policy

**GPT-SoVITS 阅读器**（Chrome 扩展，下称“本扩展”）
版本：0.1.1 ｜ 最后更新：2026-12-09

---

## 一句话说明

> **本扩展不向开发者上传任何数据，也没有开发者服务器。** 它只做一件事：把你**主动选择**的网页正文或选中文字，发送到**你自己配置的** GPT-SoVITS 服务地址（默认是你自己电脑上的 `http://127.0.0.1:9881/v1`），取回音频并在本机播放。
>
> 数据只在这两处之间流动：**你的浏览器** ↔ **你在设置里填写的那个 TTS 地址**。默认情况下这个地址就是本机，数据不离开你的电脑；只有你自己把它改成局域网或公网地址，正文才会发到那里。开发者既没有服务器，也没有账号系统，也没有遥测，看不到你读什么、听什么。

---

## 1. 收集哪些数据

本扩展**不收集**、**不上传**任何数据到开发者或第三方服务器。

不存在：账号、登录、设备指纹、崩溃上报、使用统计、广告标识符、行为分析、Cookie 追踪。

本扩展唯一的对外请求是发往**你自己配置的** TTS 服务地址（默认本机 `127.0.0.1`），详见第 3 节。除此之外没有任何上传。

## 2. 处理哪些数据（全部在本机或你指定的服务）

| 数据                                           | 何时产生                                       | 去向                                                                             |
| ---------------------------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------- |
| 网页正文 / 选中文字                            | 你点击扩展图标或使用快捷键时，按需注入脚本提取 | 仅发送到你配置的 TTS 地址；同时保存在本机浏览器存储                              |
| 文章标题、URL、分句、阅读进度                  | 提取后                                         | IndexedDB（本机）                                                                |
| 合成音频（WAV）                                | TTS 返回后                                     | IndexedDB 音频缓存（本机，默认上限 512 MiB，超出按 LRU 淘汰）                    |
| 声音预设、服务地址、推理参数                   | 你在工作台保存时                               | IndexedDB（`providers` / `voicePresets`）与 `chrome.storage.local`（当前选用项） |
| 参考音频路径与参考文本                         | 你保存声音预设时                               | IndexedDB `voicePresets`（本机）；使用 `gpt-sovits-api-v2` 接口时随合成请求发送  |
| 最近一次播放位置（文章 id、句序号、标签页 id） | 播放中                                         | `chrome.storage.local`（本机，供冷启动续播与回到原标签页高亮）                   |
| 朗读历史（文章标题 + 句子摘要）                | 句子真正开始播放时                             | IndexedDB（本机，默认 20 条，可设 0–50）                                         |
| 当前播放会话状态                               | 播放中                                         | `chrome.storage.session`（关闭浏览器即清除）                                     |
| 合成任务状态与错误摘要                         | 每次需要新合成时                               | IndexedDB（本机，错误摘要截断到 300 字符）                                       |

以上数据全部存放在**你的设备**上，没有任何一项写入开发者可访问的存储。

## 3. 网络请求

本扩展只向**你本人配置**的地址发起请求：

- 默认 `http://127.0.0.1:9881/v1`（本机 GPT-SoVITS Fabric）。此时数据不离开你的电脑。
- 你可以改为局域网或远程地址，此时会先请求该 origin 的主机权限，你同意后才生效。
- 请求内容为待合成文本、声音与推理参数；响应为音频。
- 请求不带 Cookie（`credentials: "omit"`），不跟随重定向（3xx 直接判为错误）。

**当服务地址不是 `127.0.0.1` / `localhost` 时，正文会离开本机**，由该地址的服务提供者处理。若你使用的是 `gpt-sovits-api-v2` 接口，参考音频路径与参考文本也会随请求发送。请自行确认该服务的可信度与合规性。HTTP 为非加密传输，远程部署建议使用 HTTPS 或可信隧道。

本扩展不向开发者、GitHub、Chrome Web Store 或任何分析服务发送数据。

### 3.1 共享与出售

**本扩展不出售、出租、交易或转让你的数据，也不将数据用于广告投放、信用评估或用户画像。** 扩展没有业务后端，开发者无法访问你本机的任何数据，因此也不存在“把数据交给第三方”的链路。

唯一的数据接收方是你在设置中填写的 TTS 服务地址。该地址由你自己部署或选择：

- 默认地址是本机 `127.0.0.1`，数据不离开你的设备。
- 如果你填写的是局域网或公网地址，正文与合成参数会发送到该地址。该地址的运营方可能是你本人、你的组织或你选择的第三方服务商，其数据处理方式受该服务方的政策约束，不在本政策的覆盖范围内。请只填写你信任的服务。

Chrome Web Store 及浏览器自身对扩展安装、更新、崩溃的统计由 Google 按其政策处理，不属于本扩展的数据处理行为。

## 4. 权限用途

| 权限         | 用途                                                                                           | 是否常驻            |
| ------------ | ---------------------------------------------------------------------------------------------- | ------------------- |
| `storage`    | 用 `chrome.storage.local` 保存设置与最近播放位置，用 `chrome.storage.session` 保存当前播放会话 | 是                  |
| `activeTab`  | 你点击扩展图标时访问当前标签页                                                                 | 仅点击后            |
| `scripting`  | 按需注入正文提取与高亮脚本                                                                     | 仅提取时            |
| `offscreen`  | Manifest V3 下在后台文档播放音频                                                               | 播放期间            |
| 可选主机权限 | 访问你配置的 TTS 服务地址                                                                      | 逐 origin，由你授权 |

本扩展**不**读取你的浏览历史，**不**在所有页面常驻 content script，**不**读取密码、表单、Cookie 或其他扩展的数据。

## 5. 数据删除

本扩展的数据全部存放在你的设备上，你可以随时自行删除。下面是**当前版本（0.1.1）界面上真实存在的操作路径**：

**① 清空音频缓存**

路径：阅读工作台 → 左侧栏「声音设置」→ 页面底部「本地存储」区域 →「清空音频缓存」按钮。

效果：删除 `audioCache` 与 `audioCacheMeta` 两张表里的全部 WAV 与用量元数据。

注意：**只清音频，不动文章、分句、朗读历史与播放进度。** 再次播放时会重新请求 TTS 合成。这也是本版本唯一能批量移除已合成内容的入口。

**② 裁剪 / 关闭朗读历史**

路径：阅读工作台 → 左侧栏「声音设置」→「本地存储」→「历史记录条数（0–50）」输入框，改数字后失焦或按回车即生效。

效果：调小则立即裁剪到新条数，并把超出范围的文章从历史列表中隐藏（文章本身与其播放进度仍保留）；调为 **0** 则清空全部句子历史并隐藏全部文章历史，相当于关闭历史功能。

注意：调为 0 **不会**删除文章正文与分句，只是不再展示。

**③ 删除单篇文章 / 单条历史**

**当前版本不提供单篇删除入口。** 界面上没有「删除这篇文章」「清空全部历史」按钮，也没有对应的消息接口。要移除某一篇的正文、分句与进度，目前只能走下面的第 ④ 条（卸载扩展）。

本政策如实描述这一点，而不是给出一个不存在的操作路径。

**④ 删除全部数据**

- 在 `chrome://extensions` 找到本扩展，点「移除」（卸载）。Chrome 会删除该扩展的全部本地存储：IndexedDB（文章、分句、进度、历史、音频缓存、任务记录）与 `chrome.storage.local`。
- 若想保留扩展、只清空数据，先「移除」再重新安装本扩展即可，效果等同。
- 当前播放会话保存在 `chrome.storage.session`，关闭浏览器即自动清除。

卸载是本扩展唯一能删除文章正文与分句的方式，这是当前版本的真实限制。

**⑤ 关于向开发者申请删除**

本扩展不持有你的任何数据副本，开发者手上没有你的数据，因此不存在“向开发者申请删除”的流程。若你曾把 TTS 地址配置为第三方服务，删除请求需向该服务方提出。

### 5.1 保留期

| 数据                     | 位置                                                                                         | 保留期                                        |
| ------------------------ | -------------------------------------------------------------------------------------------- | --------------------------------------------- |
| 音频缓存（WAV）          | IndexedDB `audioCache`                                                                       | 直到被 LRU 淘汰、点「清空音频缓存」或卸载扩展 |
| 音频缓存元数据           | IndexedDB `audioCacheMeta`                                                                   | 同上                                          |
| 文章正文与分句           | IndexedDB `articles` / `articleSegments`                                                     | 直到卸载扩展（无自动过期）                    |
| 播放进度                 | IndexedDB `playbackStates`                                                                   | 同上                                          |
| 朗读历史                 | IndexedDB `segmentHistory`                                                                   | 最近 0–50 条，超出即裁剪；设为 0 表示不保留   |
| 设置、声音预设、服务地址 | IndexedDB `providers` / `voicePresets`；`chrome.storage.local`（`settings`、`lastPlayback`） | 直到卸载扩展                                  |
| 最近一次播放位置         | `chrome.storage.local`                                                                       | 直到被下一次播放覆盖或卸载扩展                |
| 当前播放会话             | `chrome.storage.session`                                                                     | 浏览器会话结束即清除                          |
| 合成任务状态与错误摘要   | IndexedDB `synthesisJobs`                                                                    | 直到卸载扩展                                  |

所有数据均不上传到开发者服务器，因此不存在服务端保留期。

## 6. 远程代码

本扩展不加载、不执行任何远程代码。所有脚本随扩展包分发，符合 Chrome Web Store 的 Remote Code 政策。TTS 服务返回的内容仅作为音频数据解析，不作为代码执行。

## 7. 声音与内容责任

本扩展不内置任何声音模型或参考音频。你需自行确保对所朗读文本、参考音频与目标声音拥有合法权利。详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## 8. 儿童隐私

本扩展不面向 13 岁以下儿童，也不会有意收集儿童的个人信息。扩展不要求账号，不收集年龄、性别、位置等任何身份信息，因此无法识别用户年龄。

若你认为儿童通过本扩展提交了信息，请通过第 10 节的方式联系。由于数据不在开发者手中，实际处理方式是卸载扩展（见第 5 节第 ④ 条）。

## 9. 政策变更

本政策随扩展版本更新，最近更新日期见文首。

涉及数据处理方式（收集范围、网络请求目标、共享对象）的变更，会在扩展更新说明（Chrome Web Store 商品页的「最新动态」）中单独写明，并同步更新本文件与商店的隐私表单。

本版本（0.1.1）未内置应用内的政策变更弹窗；如需在应用内提示，会在后续版本加入。

## 10. 联系方式

- **问题反馈**：<https://github.com/OYO23333/SoVITS_Webpage_reader/issues>
- **隐私专用邮箱**：**待补 —— 发布前必须填入一个可从外部收信的真实邮箱。**

> ⚠️ 待办（发布前必须处理，否则不要提交商店）：
>
> 1. 上面的 Issue 链接指向的仓库目前是**私有**的，外部用户打不开，**不能作为有效支持入口**。
> 2. 邮箱一行现在是占位文字，Chrome Web Store 表单要求填写可用的联系邮箱，并会人工验证可达性。
> 3. 两者都就绪后，删掉这段 ⚠️ 待办说明再发布。

---

# Privacy Policy (English summary)

GPT-SoVITS Reader has no developer account system, no backend, and no telemetry. It sends the page text you explicitly choose to the GPT-SoVITS endpoint **you configure** (default `http://127.0.0.1:9881/v1`) and plays the returned audio locally. Settings, articles, history, and cached audio stay in your browser's local storage. **No data is sent to the developer, and nothing is sold or shared with third parties.** If you configure a non-loopback endpoint, your text leaves your machine and is handled by that service, under that service's own policy. When the legacy `gpt-sovits-api-v2` profile is used, the reference audio path and reference text are sent along with the request. The extension loads no remote code.

**Deleting your data.** Open the Workbench → "声音设置" (Voice settings) → "本地存储" (Local storage) section. "清空音频缓存" clears all cached audio only; it does not touch articles, history, or playback position. The "历史记录条数 (0–50)" field trims or disables reading history. This version has **no per-article delete control**; to remove articles and segments, uninstall the extension from `chrome://extensions` (which wipes its IndexedDB and `chrome.storage.local`) and install it again.

**Contact.** GitHub Issues at <https://github.com/OYO23333/SoVITS_Webpage_reader/issues>; a dedicated privacy email will be published before the store release.
