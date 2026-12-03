# 核心架构

- Service Worker：文章与设置持久化、TTS 请求、单通道合成队列、会话与取消。
- Offscreen Document：只播放 IndexedDB `audioCache` 表中的 Blob，并上报 ended/timeupdate/error。
- UI：现有 Popup 提供快速播控，Options 管理服务配置；原 Side Panel 已移除，阅读界面待重新开发。
- Content Script：按需注入，优先选择文本，其次使用 Readability 提取。
- Provider：主 Profile 是 `gpt-sovits-fabric-v1`（Fabric OpenAI 兼容接口，本机实测）；`gpt-sovits-api-v2`（`POST /tts`）保留给非 Fabric 部署，未验证。
- 缓存键：规范化文本、Provider Profile、预设修订、角色 id/名称、参考音频、权重、参数、分句版本。
- 音频使用 IndexedDB Blob；不用 JSON 消息传大音频。

## 开发与产物

- `pnpm dev` 输出 `.output/chrome-mv3-dev`，WXT 自动注入 `localhost` CSP 与 `tabs` 等开发权限。
- `pnpm build` 输出 `.output/chrome-mv3`，保持 `script-src 'self'`，不得包含开发服务器地址。
- 两套产物不要混载；排障步骤见 `docs/development.md`。
