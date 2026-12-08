# 人工验收清单

> 更新：2026-12-07（独立 Options 页已合并到工作台；变更项需重新验收）
>
> 用法：在目标 Windows Chrome 加载 `.output/chrome-mv3`，逐项勾选。失败项记录实际现象、控制台错误和复现步骤。
>
> 说明：`[x]` 表示用户实测通过，或已有等价的自动回归证据；纯视觉、真实控制台和真实 Fabric 仍需按备注人工复测。2026-12-06 自动回归为 120 项单测、21 项 E2E 全通过（E2E 全量连跑两轮）。

## A. 扩展加载与入口

- [x] A1. `chrome://extensions` 加载生产目录后无 manifest 错误，Popup 可打开。
- [x] A2. 普通文章页点击 Popup「提取并朗读」：正文被提取、开始合成，**留在原文章页并出现悬浮图标**；不再自动跳转到工作台。
- [x] A3. 在 `chrome://extensions` 或扩展商店点击「提取并朗读」：出现“当前页面不允许扩展注入脚本”一类提示，不卡在“正在提取”。
- [x] A4. Popup「阅读工作台」能打开 `workbench.html`，标题和正文正确载入。
- [x] A5. 选区存在时优先朗读选区；无选区时提取全文。
- [x] A6. Popup 不再显示「声音设置」；扩展详情不再提供独立选项页；浮层「打开完整设置」进入工作台声音设置。

## B. 悬浮控件

- [x] B1. 悬浮图标默认右下，只有一个主图标，没有卫星按钮；图标完整可见、不越出视口；页面其他按钮仍可正常点击。
- [x] B2. 点击图标展开面板；拖动图标后不会误展开/收起。
- [x] B3. 面板内暂停/继续/终止/上一句/下一句有效；暂停继续后文合成，终止同时停止朗读和后文合成。
- [x] B4. 播放推进时浮层当前句和双进度会更新：填充为全篇已就绪句数（含历史缓存命中），圆点为当前朗读句段中点，末句播完后圆点走到轨道末端。
  - 2026-12-09 自动化真机证据：`pnpm test:real-tts` 每 500ms 采样 `playback/get`，观察到 `loading 合成 0/1 active=true` → `loading 合成 1/1 active=false` → `playing offset=234ms…6112ms` → `completed`，两条进度独立推进。
- [x] B5. 浮层「声音」页能显示当前服务/角色，保存和测试按钮为禁用；“打开完整设置”打开 `workbench.html?tab=settings` 并选中声音设置。
- [x] B6. 点击「隐藏」后图标和面板消失；再次从 Popup 的「阅读工作台」或「提取并朗读」可恢复显示。
- [x] B7. 页面有重复句子时，高亮和滚动落在当前句，而不是第一处。

## C. 播放与恢复

- [x] C1. 合成过程中暂停，合成完成后再点继续：能真正开始播放；不会停在 `loading`。
- [x] C2. 播放中清空音频缓存：已进入播放的当前音频可能继续播放；下一句或恢复播放时应进入 error/可重试状态，不显示“播放中”却无声。
- [x] C3. 播放到最后一自然结束：状态变为“已读完”，`reader:activePlayback` 被清除。
- [x] C4. 暂停后等待 Service Worker 休眠（或 DevTools 停止 SW），再点继续：Offscreen 被重建时从原句/偏移恢复。
- [x] C5. 播放中切换文章/停止后立刻启动新文章：旧请求不覆盖新文章状态。
- [x] C6. 关闭 Popup 后音频继续；重新打开 Popup 状态正确。
- [x] C7. 真实 Offscreen 被关闭后继续：不出现“播放中但无声”。

## D. 设置、Fabric 与权限

- [x] D1. 首次「读取角色」弹出主机权限；允许后可读取 Fabric 角色。
- [x] D2. 拒绝权限时给出可操作提示，不写入半成品配置。
- [x] D3. 修改服务地址后旧角色失效，必须重新读取角色才能保存/试听。
- [x] D4. Fabric 地址缺少 `/v1` 时提示路径错误。
- [x] D5. 连接测试与试听成功，能听到所选角色音频。
- [x] D6. 填入 `ftp://` 或带账号密码的地址时被拒绝且不落库。
- [x] D7. 历史上限改为 0：句子历史清空、文章历史隐藏；再改回非零：文章历史重新可见，但已删除的句子记录不复活；可重新合成朗读。
- [x] D8. 清空音频缓存后用量归零；已进入播放的音频可能继续，历史句子在缓存失效后能重新合成，不反复停在合成中。

- [x] D9. 请求超时以秒显示和编辑，默认 180 秒，存储仍为 `timeoutMs=180000`；Fabric 下除语速外的推理字段置灰且不发送。
- [ ] D10. api_v2 下可编辑辅助参考音频、正文/参考语言、切分和推理参数；真实服务端返回 WAV（当前仅有映射单测）。

## E. 工作台与历史

- [x] E1. 编辑标题或正文后分句列表清空；点“开始朗读”保存为新文章并正常播放。
- [x] E2. “新建正文”后旧标题/正文/来源 URL/来源类型都不残留。
- [x] E3. 只保存、未播放的文章，关闭工作台后能从 Popup/工作台重新打开最近编辑的文章。
- [x] E4. 历史中“已读完”的文章点击后从第一句开始，而不是最后一句。
- [x] E5. 历史页在播放推进时刷新文章/句子记录。
- [x] E6. 历史句子点击后从对应 ordinal 播放；音频缓存失效时重新合成，不反复停在合成中。

## F. 安全与发布

- [x] F1. 生产 manifest 无 `host_permissions`、无开发 CSP、无 `sidePanel`。
- [x] F2. 控制台/日志不出现完整正文、参考文本或 token。
  - 2026-12-09 自动化真机证据：`real-fabric.spec.ts` 同时挂工作台页、Service Worker 与 Offscreen 文档的 `console`/`pageerror`，整条链路结束后错误 0 条；`release-zip.spec.ts` 同样为 0 条。
- [x] F3. `pnpm release:package` 生成的 ZIP 可加载，`SHA256SUMS` 存在。
- [x] F4. 已补 16/48/128 图标并接入 manifest；打包校验 PNG 尺寸。

## 自动回归对应关系（2026-12-07）

| 项目 | 自动证据                                                                                                             | 仍需人工确认                                 |
| ---- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| B1   | `tests/unit/floating/floating-panel.test.tsx`：默认右下、无卫星按钮、拖动限制在视口；`extract.spec.ts`：不挡点击     | 目标 Chrome 中图标完整可见、默认位置正确     |
| B5   | `tests/unit/provider/options-panel-embedded.test.tsx`：服务/角色展示、保存/试听禁用、打开工作台设置消息              | 真机点击后打开 `workbench.html?tab=settings` |
| B7   | `tests/unit/content/highlighter.test.ts`：重复句按上下文/序号定位并 `scrollIntoView`                                 | 真机高亮颜色、滚动观感                       |
| C2   | `playback.spec.ts`：播放中清缓存，暂停恢复后重新合成并新增 speech 请求                                               | 真机听感与状态文案                           |
| C4   | `cold-start.spec.ts`：停止 Service Worker 后继续，恢复原句和偏移；2026-12-09 在 Windows Chromium 上实跑通过          | 无                                           |
| C7   | `playback.spec.ts`：真实 Offscreen 关闭后继续，重建并播放                                                            | 无                                           |
| D3   | `options.spec.ts`：改地址后保存/试听均要求重新读取角色                                                               | 无                                           |
| D6   | `options.spec.ts`：ftp/带账号密码地址被拒绝，原配置不变                                                              | 无                                           |
| D7   | `options.spec.ts`：历史 0 后恢复最近文章，已删句子不复活，可重新播放                                                 | 无                                           |
| F1   | `release:package` 校验生产 manifest 无 host_permissions/CSP/sidePanel                                                | 无                                           |
| F2   | `tests/unit/utils/error-summary.test.ts` 脱敏单测 + `tests/real-tts/real-fabric.spec.ts` 真机三上下文控制台断言      | 无                                           |
| F3   | `release:package` 生成 ZIP + SHA256SUMS；`tests/real-tts/release-zip.spec.ts` 解包到干净 profile 加载并断言 manifest | 无                                           |
| F4   | manifest/icons 与 `icon-16/48/128.png` 已生成，打包校验 PNG 尺寸                                                     | 工具栏与商店预览观感                         |

## 概念与操作说明

- **Offscreen Document**：扩展后台创建的不可见 HTML 页面，用 `HTMLAudioElement` 解码和播放音频。它不在当前网页里显示，但能在 Popup 关闭后继续播放。
- **C4 操作**：开始播放 → 暂停 → 在 `chrome://extensions` 打开扩展的 Service Worker 控制台，停止/休眠 SW 或等待其被回收 → 回 Popup 点继续 → 确认原句继续播放。
- **C7 操作**：在扩展 Service Worker 控制台或 Offscreen 页面被关闭后，再点继续 → 应重新创建 Offscreen 并播放，不应只显示“播放中”。
- **D3 操作**：在设置页读取角色 → 只修改服务地址 → 直接点保存/试听 → 应要求重新读取角色。
- **D6 操作**：设置页输入 `ftp://example.com` 或含账号密码的地址 → 点保存 → 应拒绝且不落库。

## 已知未自动验证 / 仍需关注

1. B1/B5/B7 的图标视觉、完整设置页打开和高亮观感仍需在目标 Chrome 人工确认；逻辑已有自动回归。
2. `OptionsPanel` 的 `cacheLimitBytes` 没有可配置入口，展示上限恒为默认 512 MB。
3. 适配器 `testConnection`、`createSegments`、`getActiveConfiguration` 回退分支、`assertWeightsSupported` 仍缺直接单测。
4. 历史恢复当前按 `updatedAt` 取最近 N 篇；若产品期望按其他排序，需要再确认。
5. F2 已由真机用例覆盖（工作台 / SW / Offscreen 三处 console 监听，0 条错误）。原生主机授权气泡无法自动化：`chrome.permissions.request` 需要在浏览器 UI 上点“允许”，profile 的 Secure Preferences 有 MAC 校验、手写 `granted_permissions` 会被丢弃（已实测）。因此「授权后合成」由 `real-fabric.spec.ts` 在同一份代码上覆盖，差异仅 manifest 注入的一行 `host_permissions`。
