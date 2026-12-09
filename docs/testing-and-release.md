# 测试与发布

> 本文是自动化测试环境与打包发布的操作手册。
> 架构与业务逻辑见 `docs/architecture.md`，日常上手排障见 `docs/development.md`。

## 测试分层

| 层级          | 工具        | 运行位置               | 覆盖目标                                          | 命令                 |
| ------------- | ----------- | ---------------------- | ------------------------------------------------- | -------------------- |
| 单元          | Vitest      | Node（node/jsdom）     | 纯逻辑：分句、Provider、缓存、播放状态机          | `pnpm test`          |
| 覆盖率        | Vitest + v8 | Node                   | `src/core`、`src/providers`、`src/storage`        | `pnpm test:coverage` |
| E2E           | Playwright  | Chromium（带扩展）     | 真实扩展页面、消息路由、Offscreen 播放、SW 冷启动 | `pnpm test:e2e`      |
| E2E（发布包） | Playwright  | Chromium + 发布 ZIP    | 同上，被测对象是用户下载到的那个包                | `pnpm test:e2e:zip`  |
| 真机          | Playwright  | Chromium + 本机 Fabric | 真实 GPT-SoVITS 全链路、发布 ZIP 干净加载         | `pnpm test:real-tts` |

**边界**：E2E 用本机 mock TTS 服务，**不依赖真实 GPT-SoVITS Fabric**。真机层分两条：`real-fabric.spec.ts` 需要本机 9881 跑着 Fabric，`release-zip.spec.ts` 只需要发布 ZIP（断言 manifest 干净、许可文件随包、未授权时的提示），因此在 CI 的 package job 之后自动跑。

## 快速开始

```bash
pnpm install
pnpm exec playwright install chromium   # 首次安装浏览器
pnpm test:e2e                            # 自动 build + prepare + 跑全部 E2E
```

常用变体：

```bash
pnpm test:e2e tests/e2e/workbench.spec.ts   # 只跑某个文件
pnpm test:e2e -- --headed                   # 看真实窗口（默认就是 headed）
pnpm test:e2e:ui                            # Playwright UI 模式
pnpm test:e2e:zip                           # 用 .output 下的发布 ZIP 跑同一套用例
pnpm test:coverage                          # 单测 + 覆盖率
pnpm release:package                        # 打包 + 校验发布物
```

## Mock TTS 服务

`tests/e2e/mock-tts-server.mjs` 是一个 OpenAI 兼容的最小实现：

- `GET /v1/audio/voices` → `{"voices":[{"id":"e2e-voice","name":"E2E Voice"}]}`
- `POST /v1/audio/speech` → 合法 16-bit PCM WAV（16 kHz、单声道、1.2 秒正弦波）
- `GET /__state` → 请求计数与最近一次请求体（仅测试诊断用）

端口默认 **19881**，避开真实 Fabric 的 9881。`webServer` 在 `playwright.config.ts` 中启动，端口被占用会直接失败而不是漂移。

## E2E 扩展副本

`tests/e2e/prepare-extension.mjs` 把 `.output/chrome-mv3` 复制成 `.output/chrome-mv3-e2e`，**只改副本的 manifest**，补两条 `host_permissions`：

- `http://127.0.0.1:19881/*`：mock TTS
- `http://127.0.0.1/*`：提取测试页

生产包不受影响，发布物仍然没有常驻 TTS 主机权限。副本在每次 `pnpm test:e2e` 时自动重建。

## 已覆盖的 E2E 场景

| 场景                       | 文件                     | 断言要点                                  |
| -------------------------- | ------------------------ | ----------------------------------------- |
| 工作台打开、Popup/设置入口 | `workbench.spec.ts`      | 页面标题、按钮可见、无独立 Options 入口   |
| 手动正文保存与分句         | `workbench.spec.ts`      | 分句列表渲染、标题回显、内容完整          |
| mock 合成进入 playing      | `workbench.spec.ts`      | 状态转换、mock 请求体、缓存写入           |
| 暂停/继续/终止             | `playback.spec.ts`       | 状态机转换、终止后不回弹                  |
| 下一句推进                 | `playback.spec.ts`       | `currentOrdinal` 推进                     |
| 缓存命中不重复合成         | `playback.spec.ts`       | speech 请求数在第二轮不增长               |
| 服务不可达进入 error       | `playback.spec.ts`       | 错误状态与可见提示                        |
| 设置页配置回显             | `options.spec.ts`        | 地址、预设名从 Dexie 读出                 |
| 修改地址清空角色           | `options.spec.ts`        | `changeBaseUrl` 的失效逻辑                |
| 清空缓存                   | `options.spec.ts`        | 用量归零、状态提示                        |
| 历史上限写回               | `options.spec.ts`        | `chrome.storage.local` 回读               |
| 非法服务地址拒绝           | `options.spec.ts`        | ftp/带账号密码地址不落库                  |
| 历史关闭再开启             | `options.spec.ts`        | 最近文章恢复、已删句子不复活              |
| SW 休眠后继续并恢复偏移    | `cold-start.spec.ts`     | 停止 SW 后 resume，`segmentOffsetMs` 前进 |
| 合成挂起时终止并重新朗读   | `playback.spec.ts`       | 旧请求不阻塞新会话，最终 playing          |
| 历史 0 + 清缓存后重合成    | `playback.spec.ts`       | 保留 articleId 直接重新合成               |
| 播放中清缓存后恢复         | `playback.spec.ts`       | 不无声 resume，重新合成并新增请求         |
| 真实 Offscreen 关闭后继续  | `playback.spec.ts`       | 重建 Offscreen 并从原句播放               |
| 真实页面正文提取           | `extract.spec.ts`        | Readability 输出包含各段落                |
| 浮层不遮挡页面点击         | `extract.spec.ts`        | 注入后页面按钮仍可点击                    |
| 选区优先于全文             | `extract.spec.ts`        | `sourceType: "selection"`、文本范围正确   |
| PDF 导入与页码徽标         | `v020.spec.ts`           | 正文、分句、P1/P2 与「第 1 / 2 页」       |
| 跳页不自动播放             | `v020.spec.ts`           | 未播放/暂停跳页只移高亮，无新增语音请求   |
| 暂停跳页后继续             | `v020.spec.ts`           | 从目标页 ordinal 继续，高亮不回跳         |
| SW 终止后从 UI 继续        | `v020.spec.ts`           | 真实偏移推进或明确错误，不出现假 playing  |
| 产物 Chrome 最低版本       | `v020.spec.ts`           | `minimum_chrome_version === "119"`        |
| 跨文章导入 PDF 后跳页      | `pdf-navigation.spec.ts` | 后台会话仍属原文章，PDF 文本未被合成      |
| SW 终止后点开始朗读        | `cold-start.spec.ts`     | 不出现假 playing，失败时有明确提示        |

2026-12-10 本机 Windows Git Bash 全量结果：**28 passed (56.5s)**，0 failed / 0 skipped。E2E 依赖固定端口 19881；并行跑多个 E2E 会互相终止 mock TTS，表现为 `ECONNREFUSED 127.0.0.1:19881`，需要串行执行。

## 覆盖的边界

**能做**：

- 扩展页面（workbench/popup）的独立加载与交互
- 真实 Chromium 中的消息路由、Offscreen 音频、IndexedDB 读写
- SW 休眠后的会话恢复与句内偏移
- Offscreen 被真实关闭后的重建
- 真实网页的正文提取与选区提取

**不能自动做**（保留人工验收）：

- Chrome 原生权限弹窗的允许/拒绝（不在页面 DOM 内）
- 点击工具栏 action 图标打开 Popup 的窗口生命周期
- 真实 GPT-SoVITS Fabric 的音色质量与长文本性能
- Windows Chrome 与 CI Chromium 的最终一致性

## 打包与发布

### 本地打包

```bash
pnpm release:package
```

产物：

```
.output/gpt-sovits-reader-0.1.1-chrome.zip
.output/gpt-sovits-reader-0.1.1-chrome.zip.sha256   # ZIP 自身哈希
.output/SHA256SUMS                                  # ZIP 内逐文件哈希
```

两种哈希用途不同，不能互相替代：下载者用 `.zip.sha256` 校验整个压缩包，发布流水线解压后用 `SHA256SUMS` 校验包内每个文件。在只有 ZIP 的目录里直接 `sha256sum --check SHA256SUMS` 会全部报 `FAILED open or read`。

`verify-package.mjs` 会检查：版本一致、`minimum_chrome_version` 为 `119`、无开发标记、无 `host_permissions`、manifest 引用文件齐全、16/48/128 图标尺寸正确、许可文件齐全、无 source map，并生成上述两个校验和文件。

### CI 流水线

`.github/workflows/ci.yml` 的任务图：

```
check ──> build ──┬─> e2e
                  └─> package ──┬─> release-zip
                                └─> release（仅 v* tag）
```

- **check**：compile、单测+覆盖率、lint、format
- **build**：生产构建 + manifest 断言，产物上传
- **e2e**：下载构建产物、安装 Chromium、xvfb 下跑 E2E，失败保留 trace/screenshot
- **package**：`release:package`，生成 ZIP + `.zip.sha256` + 包内 `SHA256SUMS`
- **release-zip**：下载发布 ZIP，直接以该 ZIP 为被测对象跑完整 E2E（不再重新 build），再用干净 profile 断言 manifest 无常驻主机权限、许可文件随包、未授权时给出可操作提示
- **release**：tag 校验 → 校验 ZIP 哈希 → 解压后校验包内文件 → 上传 ZIP、`.zip.sha256`、`SHA256SUMS`

### 发布流程

```bash
# 1. 更新版本号（package.json 是唯一来源）
npm version patch   # 或 minor / major

# 2. 本地全量验证
pnpm compile && pnpm test:coverage && pnpm lint && pnpm format:check && pnpm test:e2e

# 3. 打包并校验
pnpm release:package

# 4. 打 tag 推送，触发 release job
git tag v0.1.1
git push origin v0.1.1
```

Release 附件：`gpt-sovits-reader-0.1.1-chrome.zip` + `gpt-sovits-reader-0.1.1-chrome.zip.sha256` + `SHA256SUMS`。

### 版本管理

`package.json.version` 是唯一来源。`wxt.config.ts` 的 `manifest.version` 已删除，WXT 自动回退到 `package.json`。不要在 `wxt.config.ts` 里再写死版本号。

### 图标与商店物料

`public/icons/icon-16.png`、`icon-48.png`、`icon-128.png` 已生成并接入 manifest 的 `icons` 与 `action.default_icon`。`verify-package.mjs` 会检查三张 PNG 是否在 ZIP 内、PNG 签名和 IHDR 尺寸是否匹配。

商店上架仍需单独准备截图、权限说明和发布文案；图标本身已不再是阻塞项。

## 已知问题与排障

| 现象                                | 原因                         | 处理                                  |
| ----------------------------------- | ---------------------------- | ------------------------------------- |
| E2E 超时，最后状态 completed        | WAV 太短（1.2 秒），整篇读完 | 改测暂停会话，或加长 WAV              |
| cpSync 静默退出（exit 127）         | 本机安全软件拦截目录复制     | 用 prepare 脚本的逐文件复制           |
| mock TTS 端口被占用                 | 19881 被其它进程占用         | 设 `E2E_MOCK_PORT=19882` 再跑         |
| Windows 文件锁导致 profile 删除失败 | Chrome 进程残留              | 临时目录由系统清理，不影响下次运行    |
| CI 的 `xvfb-run` 找不到             | 未安装 xvfb                  | `playwright install --with-deps` 已含 |

## 覆盖率基线

当前（2026-12-09 本地回归，v0.2 W1 commit `fa67c2d`）：

- 单元测试：30 文件 176 项通过（W1 前为 28/142 → 29/156 → 30/176，T-02 +5、T-04 +10、T-01 +5）
- E2E：21 项通过

v0.2.0 发布前回归（2026-12-10，commit `ffaa88a` 基础上）：

- 单元测试：34 文件 196 项通过
- E2E：27 项通过（47.6s），新增 PDF 导入/跳页、SW 终止后从 UI 继续、产物 manifest 119、跨文章跳页不抢占播放
- `pnpm compile` / `pnpm lint` / `pnpm format:check` 均通过
- 覆盖率（core/providers/storage）：80.81% 语句/行、76.69% 分支、88.05% 函数

覆盖率门槛设在 60/55/60（lines/branches/functions），在新增测试后逐步提高。不追求 100%，优先保证核心状态机、Provider 解析、缓存键计算的覆盖。

## 后续工作

- 补消息协议的集成测试（`tests/integration/`）：offscreen 专属路由、错误信封
- 真实 Fabric 的完整链路人工验收清单
- Windows Chrome 与 CI Chromium 的行为差异记录
- Chrome Web Store 发布材料（截图、权限说明、发布文案；图标已补齐）
