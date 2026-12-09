# R3 产品文档评审（Echo）

> 评审对象：`legion/charlie` + `legion/delta` 合并后的 `docs/product/` 六份文档
> 基线：`0.1.1`（`package.json:3`）｜评审分支：`legion/echo`｜日期：2026-12-09
> 复验：2026-12-09，合并 `e8ee97c`（charlie）+ `00b4d13`（delta），复验 C6/C7
> 方法：先跑测试，再逐项核对；只读合并，不改 charlie / delta 的文档。
>
> **2026-12-09 决策更新（后追加，见 §5）：** 用户决定放弃 Chrome 116，v0.2 目标最低版本改为 **Chrome 119**，PDF.js 精确锁 **`6.5.438`**。本文 §2 C3、§3 复验关闭项 3、§4 判断 2 以及附录 X1、X3 中所有基于「4.0.379 + Chrome 116」的建议**均已 superseded**，仅作历史核查记录保留。

## 0 结论

**通过（附一条非阻塞措辞建议）。** 当前 `0.1.1` 发布口径与 v0.2 的 PDF/EPUB 技术方向一致，测试基线可复现；C6、C7 复验通过，C3 的 v0.2 版本同步项已补，未发现阻塞 signoff 的 P0。

> **结论适用范围：只评文档一致性与可追溯性，不评实现。** 版本口径改 119 后，T-02/T-03/T-04 等任务在代码里尚未落地（manifest 仍 150、`package.json` 无 pdfjs 依赖），X4 的 P4 五条 spec 也还没写。所以“文档评审通过”不等于“任务实现验收通过”；v0.2 的 signoff 仍需按 `v0.2.0-tasks.md` 的 DoD 在 119 真机上复核。
>
> **时间点补注（2026-12-09 文档收尾，commit `fa67c2d`）**：本文件所有 29/156 是 2026-12-09 早些时候的评审快照。W1 合入 T-01/T-02/T-04 后，manifest 已是 `minimum_chrome_version: "119"`、`package.json` 已锁 `pdfjs-dist: "6.5.438"`，测试基线为 **30 文件 / 176 用例**（T-02 +5、T-04 +10、T-01 +5）。评审结论本身仍成立，数字已不是当前状态。

- 通过：C1~C8（8/8）
- 不通过：无
- 存疑：无
- P0：0 条；P1（阻塞 signoff）：0 条 —— 以上均指**文档层**，实现前置见 §5 末尾清单
- 非阻塞建议：1 条（C4 的“夹具/追加用例”措辞）

## 1 `pnpm test` 原文证据

命令：`pnpm test`（Echo worktree，Vitest 2.1.9；先执行 `pnpm install --offline --frozen-lockfile`）

```text
 Test Files  29 passed (29)
      Tests  156 passed (156)
   Duration  4.81s (transform 7.12s, setup 0ms, collect 10.81s, tests 3.35s, environment 7.93s, prepare 8.19s)
```

结论：29 文件 / 156 用例全部通过，与 `docs/product/test-baseline.md:9,22-24` 的 29/156 一致。首次在空 worktree 直接跑 `pnpm test` 因缺 `node_modules` 失败（`vitest: command not found`），安装依赖后复跑通过；这是环境准备问题，不是测试失败。

## 2 C1~C8 逐条结论

> 本节引用的行号基于 `3bd0cd5` 快照。本轮统一版本口径后部分文档行号已偏移，定位以章节名/表格行为准，不以行号为准。

| 项  | 结论                          | 证据                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | 需要谁改                      |
| --- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| C1  | 通过                          | 六份文档基线均为 `0.1.1`：`tech-boundaries.md:3`、`roadmap.md:3`、`test-baseline.md:3`、`prd-pdf-epub.md:3`、`store-launch.md:3`；目标版本为 v0.2.0~v1.0.0：`roadmap.md:23,43,61,78,95`。未把 `0.1.0` 当现状；`roadmap.md:190` 明确把 README/docs 中的旧 `0.1.0` 字面量列为待修文案。                                                                                                                                                                                                                       | 无                            |
| C2  | 通过                          | `test-baseline.md:9` 与 `:22-24` 为 29/156；`:31-49` 逐文件表相加为 156（左列 96 + 右列 60），文件数 29；`prd-pdf-epub.md:197`、`store-launch.md:19,300` 均引用 29/156；`roadmap.md` 不另引用测试数。未发现互相矛盾的数字。                                                                                                                                                                                                                                                                                 | 无                            |
| C3  | 通过（版本口径已 superseded） | 权限逐条对应 `wxt.config.ts:34-35`：`storage`、`activeTab`、`scripting`、`offscreen`、`optional_host_permissions (http://*/*, https://*/*)`，见 `store-launch.md:29-52`；无多写或少写。版本现状 `minimum_chrome_version: "150"`（`wxt.config.ts:25`、`test-baseline.md:177`）与目标版本已按“0.1.1 现状 / v0.2 目标”区分；`store-launch.md:22` 第 11 项已补 v0.2 发布时的同步动作。**原文的目标“116”已被 119 取代，见 §5。**                                                                                 | 无                            |
| C4  | 通过                          | PRD D1/D2/D3（`prd-pdf-epub.md:72,74,76`）与 R1 结论一致：缓存键不加 source/page/chapter 维度（`prd-pdf-epub.md:59`、`tech-boundaries.md:252-288`），PDF 换行在 adapter 内处理（`prd-pdf-epub.md:76`），去重不伪造 `sourceUrl`（`prd-pdf-epub.md:74`）。`prd-pdf-epub.md:61` 的“不红现有 spec”以“不新增必填字段、不改三参签名”为条件；`test-baseline.md:92-107` 的 5 个“契约变更才红”是条件句，条件已写清。`test-baseline.md:95` 的“需改夹具”与 PRD 的“追加章节边界用例”措辞可统一，但不影响契约结论。      | 建议 delta 统一措辞（非阻塞） |
| C5  | 通过                          | `store-launch.md:104-128` 保留 MIT、只对云端 TTS/同步/支持等服务收费、代码本体不闭源、当前商店不出现付费字样；`roadmap.md:7,70,102` 明确 MIT、Freemium 只预留不实现、不开启商业化流程。两者不矛盾。                                                                                                                                                                                                                                                                                                         | 无                            |
| C6  | 通过                          | 复验 `roadmap.md`：v0.2 版本治理 `:31` 为“待补（v0.2 设计轮）”；v0.3 四行 `:47-50` 分别为“待补（v0.3 设计轮）”/`ux-boundaries.md` B2、B3/B1、B3/C1、C2；v0.4 四行 `:65-68` 均为“待补（v0.4 设计轮）”；v0.5 四行 `:82-85` 均为“待补（v0.5 设计轮）”；v1.0 四行 `:99-102` 均为“待补（v1.0 设计轮）”。每行都有章节号或“待补”，不再留空。                                                                                                                                                                       | 无                            |
| C7  | 通过                          | 抽查 6 处：`src/core/extraction/pdf/`、`src/core/extraction/epub/` 当前不存在，但 `prd-pdf-epub.md:53,55` 明确标“新增”，`roadmap.md:27-28` 已改用 `pdf/`、`epub/` 并指向 PRD §3.1；`tests/unit/workbench/document-import.test.tsx` 不存在，但 `prd-pdf-epub.md:23,209` 明确标“待新增”；`src/services/article-service.ts`、`src/core/playback/playback-controller.ts`、`src/utils/error-messages.ts` 均存在。6/6 满足“存在或明确标待新增”，旧的 `pdf-reader.ts`/`epub-reader.ts` 失效路径已消除。            | 无                            |
| C8  | 通过                          | 抽 10 段：`roadmap.md:13`（价值闭环）、`:17-19`（三个断裂点，带文件行号）、`:33`（明确不做）、`prd-pdf-epub.md:9`（目标含输入/动作/结果）、`test-baseline.md:28`（历史基线对比）、`:111`（无 extraction spec 的证据）、`ux-boundaries.md:5`（设计原则，可执行约束）、`store-launch.md:60`（single purpose，18 词）、`:179`（一句话钩子）、`:183`（发布标题）。其中 7 段有可执行信息，3 段是营销/愿景：`roadmap.md:13`、`store-launch.md:179`、`store-launch.md:183`。这三句不构成 P0，但不应进入 PRD/验收。 | 无（GTM 文案保留）            |

## 3 必须修的问题（P0）与建议修（P1）

### P0（阻塞 signoff）

无。

### P1（阻塞 signoff）

无。

### 复验关闭项

1. **C6 路线图可追溯性（charlie `e8ee97c`）**：已加“对应文档/章节”列，v0.3~v1.0 无落点的行统一写“待补（vX 设计轮）”。
2. **C7 落点路径（charlie `e8ee97c` + delta `00b4d13`）**：roadmap 的 PDF/EPUB 路径已对齐 PRD 的 `src/core/extraction/pdf/`、`src/core/extraction/epub/`；PRD 的测试路径已标“待新增”。
3. **C3 商店版本同步（delta `00b4d13`）**：`store-launch.md:22` 第 11 项已把 v0.2 的版本同步写成发布门禁。**（已 superseded：目标版本由 116 改为 119，见 §5。）**

### 剩余非阻塞建议

1. **C4 夹具措辞（delta，低优先级）**：`test-baseline.md:95` 说 D1 需要“改夹具”，`prd-pdf-epub.md:61,217` 说“不改现有断言、只追加兼容用例”。建议改成“新增多章节夹具，不改既有 ordinal/session 断言”，避免实现者误以为要重写 playback-controller 测试。

## 4 三条给用户的产品判断

1. **v0.2 的真正风险在“单 Article + 全文 ordinal”与现有播放恢复/缓存的耦合，不在 PDF 解析本身。** 先用 3 页 PDF + 3 章 EPUB 做纵向切片，验证导入、分句、首句播放、关闭重开恢复、章节边界五件事，再谈多角色和 Provider。
2. **Chrome 降级是低成本高回报，但必须三处同源：manifest、CI 断言、商店文案。** 当前 0.1.1 写 150+ 没问题；第 11 项已把 v0.2 的同步动作写进发布门禁，下一步只需在 v0.2 发布时执行。**（已 superseded：目标由 116 改为 119，因为 PDF.js `6.5.438` 需要 `Promise.withResolvers`。三处同源的要求不变，见 §5。）**
3. **多角色、第二 Provider、站点规则、i18n 已在路线图标“待补”，但仍无 PRD/UX 落点。** 在 v0.2 前不要把“预留”写成“即将上线”；对外只说已验收的 PDF/EPUB、119 降级和冷启动恢复，能减少“路线图当承诺”的预期落差。

## 附录：v0.2.0 任务单交叉核对

> 核对对象：`v0.2.0-tasks.md`（fc34876）、`v0.2.0-preflight.md`（155377a）、`tech-boundaries.md`。只核对，不改任务单。
>
> **行号说明：** 本节所有 `:NN` 均指向 `3bd0cd5` 快照。统一版本口径后行号已偏移，按章节名定位。

### X1 pdfjs-dist 版本锁定：冲突（**已 superseded**，结论改为锁 6.5.438 + Chrome 119）

> **本节为历史记录，不再作为行动项。** 下方“必须锁 `4.0.379` / 目标 116”的建议已被用户决定推翻：PDF.js 锁 `6.5.438`，最低版本 119。保留原文用于追溯判断依据。

- preflight `v0.2.0-preflight.md:37-50,195`：`pdfjs-dist` 6.5.438 的 legacy 构建仍直接调用 `Promise.withResolvers`（Chrome 119+），116 加载即 `TypeError`，必须锁 `4.0.379`；P7 第 1 项为此列 0.5 天。
- tasks `v0.2.0-tasks.md:42` 的 T-04 只写“用 pdf.js”，没有版本；`:49` 的 T-11 worker 没有版本；`:45` 的 T-07 只改 Chrome 150→116；`:201-202` 仍写 `pdfjs-dist/legacy/...`，未锁 `4.0.379`；DoD `:20` 没有 116 导入 PDF 的冒烟。
- 补：T-04 第 42 行/详设 `:188-225` 加“`package.json` 锁 `pdfjs-dist@4.0.379`，禁止 `^`/`latest`”；T-11 第 49 行指定同一版本；T-07 或 DoD 第 20 行加“116 导入 PDF 不出现 `Promise.withResolvers` TypeError”。另 T-04 的 `legacy/` 路径与 preflight 推荐的 `build/` 路径（`:70-74`）需统一。需要 charlie 补。

### X2 T-01 落点：一致

- tasks `v0.2.0-tasks.md:39` 的 T-01 落点为 `playback-controller.ts`；详设 `:78-82` 指 `restoreFromStorage()` `:73`、`run()` `:260`、`requestOffscreenPlay` `:308`；改法 `:86-88` 在 `:307` 前 `ensureOffscreen(signal)`，并在 `restoreFromStorage()` 对 `playing` 且 Offscreen 不在的会话降级。
- tech-boundaries `:93-95` 同结论：`restoreFromStorage()` `:73-131`，`run()` 只在 `startExclusive()` `:206` 调过 `ensureOffscreen()`，`requestOffscreenPlay` `:308`；建议在 `run()` 发 play 前补 `ensureOffscreen(signal)`。
- 结论一致；tasks 多出的 `playing` 降级是补充，不是冲突。无需补。

### X3 27.5 人日与 4 周 × 2 人：冲突（排期口径）（**旧表数字，已按新口径重算**）

- tasks `:70` 合计 27.5 人日；`:274` 写“2 人 × 20 天 = 40 人日；开发 27.5，其余为评审、联调、回归与缓冲”。
- 排期表 `:278-281` 实际分配为 W1 4+4=8、W2 4+4=8、W3 3.5+4=7.5、W4 4.5+3.5=8，合计 **31.5 人日**，不是 27.5；差额 4.0 藏在 W4 的“T-26 联调、全量回归、发布门禁（4.5）”里，未标为 overhead。
- 40 名义容量下 31.5 已排、缓冲 8.5；按 80% 实际可用（32 人日）只剩 **0.5 人日**缓冲，无法吸收 preflight `:201-203` 的 116 真机回归 1 天外部依赖。
- 补：tasks `:274` 改成“开发 27.5 + 发布/回归 4.0 = 31.5 已排；40 名义容量，按 80% 可用 32，缓冲 0.5”；或把 W4 4.5 拆成 T-26 1.0 + 发布 3.5，并明确 31.5。需要 charlie 补。

- **复核结论（2026-12-09，本文件作者重算）：** 逐行任务表 T-01~T-30 相加确实是 **27.5**。原周表标注合计 31.5（W1 8.0、W2 8.0、W3 7.5、W4 8.0），但 W3 的 Delta 实际是 T-13 1.5 + T-14 0.5 + T-16 1.5 + T-17 1.0 = **4.5**，不是 4.0，故原周表真实合计 **32.0**。与任务表 27.5 的 4.5 差额来自：T-26 在 Charlie W4（“T-26 联调”）与 Delta W4（“T-18、T-26、T-29、T-30”）各记 1.0，双计 **1.0**；Charlie W4 另有 3.5 人日全量回归/发布门禁，任务表未列。1.0 + 3.5 = 4.5。
- **现行口径（已写入 tasks）：** 缓存/首句 8 条（T-06、T-19～T-25，合计 5.5）按 roadmap 版本范围移到 v0.3；v0.2 开发为 **22 条 / 22.0 人日**；排期表 22.0 开发 + 10.5 非开发（评审 3.0、联调 2.0、发布门禁 4.0、Delta 补测 1.5）= **32.5 已排**，40 名义 / 80% 可用 32.0，超排 0.5、**缓冲为 0**。这是需要下一次估算收敛的遗留项，不是已批准的工期。
- **附带发现（已在新表修正）：** 旧周表 W2 的 Charlie 栏为 T-09、T-06、T-19、T-21、T-22、T-23（4.0），T-27/T-28 实际排在 W3（与 T-20、T-24、T-25 合计 3.5）；旧表的错误是 W4 的 T-26 双计 1.0 与 W3 Delta 少标 0.5，不是 T-27/T-28 错周。现有新表已按逐行任务重排：Charlie 16.0、Delta 16.5，合计 32.5。

### X4 P4 五个会红 spec 与 T-03 验收：冲突

- preflight `:137-149` 列了 5 个 spec 的新增 `it`：`cache-key`、`lifecycle`、`playback-controller`、`article-service`、`history-repository`；第 4 条要等 D2 落地。
- tasks `:41` 的 T-03 验收只写“5 个契约 spec 仍绿”，对应测试只列新增 `article-input-source-types.test.ts`；详设 `:184-186` 也只说“原样通过”，没有 P4 五条新增 `it`。
- 补：T-03 第 41 行验收加“P4 五条新增 it 落地”；对应测试列五个 spec；`article-service` 用例依赖 T-14/D2（`:52`）。需要 charlie + delta 补。

## 5 决策记录：目标 Chrome 119 + PDF.js 6.5.438（2026-12-09）

**用户决定：** 可以放弃 Chrome 116 兼容，以较新的 PDF.js 为优先。

**版本口径的确立过程：**

1. 技术证据指向 PDF.js `6.5.438` 的 `build/` 与 `legacy/` 构建都直接调用 `Promise.withResolvers`，无 polyfill，Chrome 119 起才提供。因此若锁 6.5.438，运行时最低版本就是 **119**。
2. 备选方案是回退到 `4.0.379` 以保住 116；用户明确不选它，接受 116 用户无法安装。
3. 最终口径：**0.1.1 实际最低版本仍是 150（代码未改）；v0.2.0 目标最低版本 Chrome 119；Chrome 116 不再作为验收目标，低于 119 由安装阶段拒绝。**
4. PDF.js 精确锁 `6.5.438`，不使用 `^` 或 latest；升级需重跑体积 gate 与 `Promise.withResolvers` 基线核对。

**已被本次决策取代（superseded）的旧建议：**

| 位置                | 旧建议                                                          | 现口径                                        |
| ------------------- | --------------------------------------------------------------- | --------------------------------------------- |
| §2 C3 版本对照      | 目标 116（`roadmap.md` v0.2 兼容任务行、`ux-boundaries.md` A3） | 目标 119                                      |
| §3 复验关闭项 3     | 商店门禁写 150→116                                              | 商店门禁写 150→119                            |
| §4 判断 2           | “Chrome 116 降级低成本高回报”                                   | “Chrome 119 降级”，成本相近，收益仍成立       |
| §4 判断 3           | 对外宣传“116 降级”                                              | 对外宣传“119 降级”，不提前宣称已支持          |
| 附录 X1             | 锁 `4.0.379`，`legacy/` 统一，补 116 PDF 冒烟                   | 锁 `6.5.438`，`build/` 路径，119 真机冒烟     |
| 附录 X3             | 旧表排期 31.5 人日、缓冲 0.5                                    | v0.2 22.0 开发 + 10.5 overhead = 32.5，缓冲 0 |
| 附录 X4 的 116 部分 | 116 导入 PDF 冒烟                                               | 119 导入 PDF 冒烟                             |

**尚未实现（本轮只改文档）：**

- `wxt.config.ts:25` 仍为 `minimum_chrome_version: "150"`。
- `scripts/verify-package.mjs:26` 仍为 `REQUIRED_MIN_CHROME_VERSION = "150"`。
- `.github/workflows/ci.yml:67` 仍断言 150。
- `tests/real-tts/release-zip.spec.ts:66` 仍断言 `"150"`。
- `src/services/offscreen-service.ts:9,10,23` 仍调用 `chrome.offscreen.hasDocument()`。
- `package.json` 尚无 `pdfjs-dist` 依赖；锁文件未更新；`cmaps/` 资源复制脚本未落地。
- 未在真实 Chrome 119 上跑过任何测试。
- PDF.js `6.5.438` 的 zip 体积增量未实测，只按解包字节数估算。

**新口径下的遗留 P0/P1：**

- P0：无新增。原有 5 项 P0（隐私政策 URL、Single purpose、权限理由、联系邮箱、数据披露）与版本无关，保持不变。
- P1：T-04 必须锁精确版本并补 `Promise.withResolvers` 基线断言；T-11 资源复制需按 `cmaps` 必需 / `standard_fonts` 可选落地；CI 需加 bundle-size gate；`release-zip.spec.ts:66` 与 `scripts/verify-package.mjs:26` 的 150 断言必须与 `wxt.config.ts` 同批改，否则 CI 直接红。
