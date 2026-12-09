# Chrome 应用商店截图（1280×800）

全部为**真实构建产物**（`pnpm build` → `.output/chrome-mv3`）在真实 Chromium 中运行的截图，由 Playwright 驱动、由 `scripts/capture-screenshots.mjs` 自动生成。无占位图、无 P 图、无 mockup。

- 视口：严格 `1280 × 800`，`deviceScaleFactor: 1`（CWS 只认 1280×800 或 640×400 的逻辑像素，DPR 2 会产出 2560×1600 被拒）
- 浏览器：Playwright `chromium` channel，`headless: true`，`colorScheme: "light"`（设置页有 `prefers-color-scheme: dark` 分支，必须强制浅色），`locale: "zh-CN"`
- 每次截图后读 PNG IHDR 校验真实宽高，不符即失败退出
- 脚本幂等：只清目录下的 `*.png`，`README.md` 保留

## 五张图与卖点

| 文件                       | 卖点                                       | 真实呈现内容                                                                                                                                                                                                                                                                                                                       |
| -------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `01-floating-reading.png`  | 网页内浮层播放条 + 句级点读、当前句高亮    | 一篇真实 http 长文页面（`docs/overview.md` 渲染），正文第 3 句底色 `#fde68a` 高亮；右下角 58px 圆形浮层图标展开为面板：header「阅读器」+ 朗读/声音 tab、eyebrow「正在阅读」、文章标题、状态「播放中」、句子框显示当前句原文、时间 `0:00`、四个控制按钮（← / 暂停 / → / 终止）、「打开阅读工作台」、footer「本地语音 · GPT-SoVITS」 |
| `02-workbench.png`         | 工作台：双进度条（合成 vs 朗读）+ 分句列表 | 侧栏三项导航（正文与分句 active）；顶栏「阅读工作台」+ 文章标题 +「高级设置」；动作「开始朗读」「保存正文」「新建正文」；状态行「播放中」+「第 13 / 222 句」；进度条紫色合成填充（已就绪 9 句）+ 圆点游标落在第 13 句；播放控制 4 键；左卡标题 + 正文（8728 字，可编辑）；右卡分句列表第 13 项底色 `#eaf2e2` 高亮                  |
| `03-provider-settings.png` | 本机 TTS 配置 + 音色选择                   | 声音设置页：接口类型「GPT-SoVITS Fabric（OpenAI 兼容，推荐）」、服务地址 `http://127.0.0.1:9881/v1`、hint「Fabric 地址需包含 /v1，默认端口 9881。」、请求超时 `180`；声音组预设名称「默认声音」、角色下拉「三处理-コユキ（role）」+「读取角色」按钮。角色列表来自本机真实 Fabric `GET /v1/audio/voices`                            |
| `04-history.png`           | 朗读历史与续播（本地记录可控）             | 「朗读历史」tab：左栏「最近文章」1 项（标题 +「播放中 · 13 / 222 句」）；右栏「最近句子」4 项，为真实播放写入的句子（第 13 / 3 / 2 / 1 句），每项下方「缓存可用」                                                                                                                                                                  |
| `05-cache-panel.png`       | 本地缓存与存储上限可控                     | 设置页「本地存储」卡片：`音频缓存 337.9 KB / 512.00 MB`、「清空音频缓存」按钮、「历史记录条数（0–50）」= `20`；上方可见「保存配置」「连接测试与试听」与两个高级参数折叠项                                                                                                                                                          |

## PDF 截图的缺口

`04-pdf-reading.png` **未产出**，原因：`src/core/extraction/pdf/pdf-text-extractor.ts` 已实现，但 `extract-article.ts` 没有 PDF 分支，`src/entrypoints/` 与 `src/components/` 下无任何 PDF 入口（`grep -ril pdf src/entrypoints src/components` 无命中）。UI 上不存在可截的 PDF 朗读界面，因此不做伪造，第 4 张改用「朗读历史」。

> PDF 截图待 v0.2 的 **T-10（文档导入入口）+ T-11（pdf.js worker 接入）** 落地、提取链路接到 `extract-article.ts` 之后补（T-04 只是已交付的提取库，还没有调用点）。补齐时在脚本里加一段：打开本地 PDF → 提取 → 工作台分句 → 截图，文件名 `04-pdf-reading.png`，并同步更新 `docs/product/store-launch.md` §6.2 的表。

## 重跑

```bash
node scripts/capture-screenshots.mjs              # 完整：pnpm build + 准备 e2e 扩展目录 + 截图
node scripts/capture-screenshots.mjs --skip-build # 复用已有 .output/chrome-mv3
```

脚本自动拉起 `tests/e2e/mock-tts-server.mjs`（端口 19881）用完即关，已存在则复用；用户数据目录为临时目录，跑完删除。

依赖：

- **mock TTS（19881）** 负责合成，让界面进入「有内容、有进度」的真实状态。本机真实 Fabric 单句合成约 23 秒，无法在截图窗口内等出进度条。
- **真实 Fabric（9881）** 用于 03 的角色列表。若 9881 不在线，03 会退化为只展示已保存的 `voiceId`，脚本仍会完成并给出提示。
- 扩展目录 `.output/chrome-mv3-e2e` 由 `tests/e2e/prepare-extension.mjs` 生成，并在其 manifest 的 `host_permissions` 中追加 `http://127.0.0.1:9881/*`（等价于用户在设置页授予可选主机权限），设置页才能列出真实角色。

## 与 `docs/product/store-launch.md` 的差异

`store-launch.md` §6.2 里的旧文件名是 `screenshot-1-popup.png` … `screenshot-5-history.png`，与这里的 `01-…` … `05-…` 不一致。上传 CWS 时以本目录为准，后续可把 §6.2 表格对齐到本清单。
