# 隐私政策 / Privacy Policy

**GPT-SoVITS 阅读器**（Chrome 扩展，下称“本扩展”）
最后更新：2026-12-08

---

## 一句话说明

本扩展没有开发者账号系统、没有业务后端、没有遥测。它只做一件事：把你**主动选择**的网页正文或选中文字，发送到**你自己配置的** GPT-SoVITS 服务地址，取回音频并在本机播放。

---

## 1. 收集哪些数据

本扩展**不收集**、**不上传**任何数据到开发者或第三方服务器。

不存在：账号、登录、设备指纹、崩溃上报、使用统计、广告标识符、行为分析。

## 2. 处理哪些数据（全部在本机或你指定的服务）

| 数据                          | 何时产生                                       | 去向                                                |
| ----------------------------- | ---------------------------------------------- | --------------------------------------------------- |
| 网页正文 / 选中文字           | 你点击扩展图标或使用快捷键时，按需注入脚本提取 | 仅发送到你配置的 TTS 地址；同时保存在本机浏览器存储 |
| 文章标题、URL、分句、阅读进度 | 提取后                                         | `chrome.storage.local` 与 IndexedDB（本机）         |
| 合成音频（WAV）               | TTS 返回后                                     | IndexedDB 音频缓存（本机，上限 512 MiB）            |
| 声音预设、服务地址、推理参数  | 你在工作台保存时                               | `chrome.storage.local`（本机）                      |
| 当前播放会话状态              | 播放中                                         | `chrome.storage.session`（关闭浏览器即清除）        |

## 3. 网络请求

本扩展只向**你本人配置**的地址发起请求：

- 默认 `http://127.0.0.1:9881/v1`（本机 GPT-SoVITS Fabric）。
- 你可以改为局域网或远程地址，此时会先请求该 origin 的主机权限，你同意后才生效。
- 请求内容为待合成文本、声音与推理参数；响应为音频。

**当服务地址不是 `127.0.0.1` / `localhost` 时，正文与参考文本会离开本机**，由该地址的服务提供者处理。请自行确认该服务的可信度与合规性。HTTP 为非加密传输，远程部署建议使用 HTTPS 或可信隧道。

本扩展不向开发者、GitHub、Chrome Web Store 或任何分析服务发送数据。

## 4. 权限用途

| 权限         | 用途                             | 是否常驻            |
| ------------ | -------------------------------- | ------------------- |
| `storage`    | 保存设置、文章、历史、播放进度   | 是                  |
| `activeTab`  | 你点击扩展图标时访问当前标签页   | 仅点击后            |
| `scripting`  | 按需注入正文提取与高亮脚本       | 仅提取时            |
| `offscreen`  | Manifest V3 下在后台文档播放音频 | 播放期间            |
| 可选主机权限 | 访问你配置的 TTS 服务地址        | 逐 origin，由你授权 |

本扩展**不**读取你的浏览历史，**不**在所有页面常驻 content script，**不**读取密码、表单、Cookie 或其他扩展的数据。

## 5. 数据删除

- 工作台 → 历史：单篇删除或全部清空。
- 工作台 → 缓存：清空音频缓存。
- 卸载扩展：浏览器会删除该扩展的全部本地存储。

本扩展不持有你的任何数据副本，因此不存在“向开发者申请删除”的流程。

## 6. 远程代码

本扩展不加载、不执行任何远程代码。所有脚本随扩展包分发，符合 Chrome Web Store 的 Remote Code 政策。TTS 服务返回的内容仅作为音频数据解析，不作为代码执行。

## 7. 声音与内容责任

本扩展不内置任何声音模型或参考音频。你需自行确保对所朗读文本、参考音频与目标声音拥有合法权利。详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## 8. 儿童

本扩展不面向儿童，不收集任何年龄相关信息。

## 9. 变更

本政策随扩展版本更新。涉及数据处理方式的变更会在扩展内显著提示，并同步更新本文件与商店隐私表单。

## 10. 联系方式

通过项目仓库 Issue 反馈：<https://github.com/OYO23333/SoVITS_Webpage_reader/issues>

---

# Privacy Policy (English summary)

GPT-SoVITS Reader has no developer account system, no backend, and no telemetry. It sends the page text you explicitly choose to the GPT-SoVITS endpoint **you configure** (default `http://127.0.0.1:9881/v1`) and plays the returned audio locally. Settings, articles, history, and cached audio stay in your browser's local storage. No data is sent to the developer or any analytics service. If you configure a non-loopback endpoint, your text leaves your machine and is handled by that service. The extension loads no remote code.
