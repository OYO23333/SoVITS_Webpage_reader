# 浏览器端到端测试

Playwright 驱动 Chromium 加载真实扩展，覆盖 Popup / 工作台 / 页面浮层三条入口、消息路由、Offscreen 播放与 Service Worker 冷启动。

```bash
pnpm test:e2e        # 先 pnpm build，再用构建目录跑
pnpm test:e2e:zip    # 用发布 ZIP 跑同一套用例
```

- `prepare-extension.mjs` 把被测扩展复制成 `.output/chrome-mv3-e2e`，只给副本补 mock TTS 的 `host_permissions`，生产包保持干净。
- `E2E_SOURCE_ZIP` 指向发布 ZIP 时改为解包该 ZIP 并跳过构建，用于确认「用户下载到的那个包」与源码一致。
- `mock-tts-server.mjs` 是 OpenAI 兼容的最小 TTS 实现，固定 19881 端口，避开真实 Fabric 的 9881。
