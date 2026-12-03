# GPT-SoVITS 阅读器

网页正文阅读器 + GPT-SoVITS 语音适配器 + 分句后台播放器。Chrome Manifest V3 / WXT / React / TypeScript / Dexie。

## 已实现的基础骨架

- 按需注入当前网页，优先朗读选区，否则使用 Readability 提取正文。
- 正文编辑、中英文分句、长句拆分、文章与阅读进度持久化。
- GPT-SoVITS Fabric OpenAI 兼容接口（`/v1/audio/voices` + `/v1/audio/speech`）与旧 api_v2 Profile 适配器、WAV 签名校验、有限重试和超时取消。
- 当前句优先、后续句预取、会话失效、播放/暂停/停止/上一句/下一句。
- Offscreen Document 后台播放，Popup 关闭后继续。
- Popup / Options、声音预设、连接测试、缓存键与 LRU 基础函数；原侧栏已移除，阅读 UI 待重新开发。
- 分句、队列和 Provider 解析单元测试。

## 启动

```bash
pnpm install
```

开发模式（HMR）：

```bash
pnpm dev
```

保持终端运行，在 `chrome://extensions` 加载 WXT 打印的开发目录，默认是 `.output/chrome-mv3-dev`。

生产模式：

```bash
pnpm compile
pnpm test
pnpm build
```

在 `chrome://extensions` 加载 `.output/chrome-mv3`。不要用生产目录跑 HMR，也不要把开发版脚本混进生产包；WXT 只在开发模式给 CSP 放行 `localhost:3001`。

Fabric 侧：在「其他 → API 与 MCP」开启「OpenAI 兼容接口」，默认 `http://127.0.0.1:9881/v1`。扩展侧：打开“声音设置”，接口类型选 Fabric，服务地址填到 `/v1`，点击“读取角色”选择角色（本机实测 `run_v1`），保存并做“连接测试与试听”。原阅读侧栏已移除；正文提取、文章保存和分句播放协议仍保留，待新 UI 接入。

参考音频与参考文本在 Fabric「合成」页按角色管理；扩展固定请求 WAV，并在缓存键中包含角色 id。完整上手、排障与已知问题见 `docs/development.md`。

## 尚未验证/后续

- Fabric OpenAI 兼容接口已在本机实测（voices 与 speech 返回 WAV；扩展端连接测试与试听通过）；旧 `gpt-sovits-api-v2` 未在真实部署验证。
- Offscreen、站点权限、连续播放和高亮仍需在目标 Chrome 实测。
- 自动权重切换、上传参考音频、完整任务历史、站点规则、PDF/EPUB 未实现。
- 旧 Profile 的参考音频使用服务端路径，不能填写浏览器 `C:\fakepath` 或上传文件路径。

更多说明见 `docs/`。
