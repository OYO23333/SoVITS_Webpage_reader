# R3 产品文档评审（Echo）

> 评审对象：`legion/charlie` + `legion/delta` 合并后的 `docs/product/` 六份文档
> 基线：`0.1.1`（`package.json:3`）｜评审分支：`legion/echo`｜日期：2026-12-09
> 复验：2026-12-09，合并 `e8ee97c`（charlie）+ `00b4d13`（delta），复验 C6/C7
> 方法：先跑测试，再逐项核对；只读合并，不改 charlie / delta 的文档。

## 0 结论

**通过（附一条非阻塞措辞建议）。** 当前 `0.1.1` 发布口径与 v0.2 的 PDF/EPUB 技术方向一致，测试基线可复现；C6、C7 复验通过，C3 的 v0.2 版本同步项已补，未发现阻塞 signoff 的 P0。

- 通过：C1~C8（8/8）
- 不通过：无
- 存疑：无
- P0：0 条；P1（阻塞 signoff）：0 条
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

| 项  | 结论 | 证据                                                                                                                                                                                                 | 需要谁改 |
| --- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| C1  | 通过 | 六份文档基线均为 `0.1.1`：`tech-boundaries.md:3`、`roadmap.md:3`、`test-baseline.md:3`、`prd-pdf-epub.md:3`、`store-launch.md:3`；目标版本为 v0.2.0~v1.0.0：`roadmap.md:23,43,61,78,95`。未把 `0.1.0` 当现状；`roadmap.md:190` 明确把 README/docs 中的旧 `0.1.0` 字面量列为待修文案。 | 无       |
| C2  | 通过 | `test-baseline.md:9` 与 `:22-24` 为 29/156；`:31-49` 逐文件表相加为 156（左列 96 + 右列 60），文件数 29；`prd-pdf-epub.md:197`、`store-launch.md:19,300` 均引用 29/156；`roadmap.md` 不另引用测试数。未发现互相矛盾的数字。 | 无       |
| C3  | 通过 | 权限逐条对应 `wxt.config.ts:34-35`：`storage`、`activeTab`、`scripting`、`offscreen`、`optional_host_permissions (http://*/*, https://*/*)`，见 `store-launch.md:29-52`；无多写或少写。版本现状 `minimum_chrome_version: "150"`（`wxt.config.ts:25`、`test-baseline.md:177`）与目标 116（`roadmap.md:23,29`、`ux-boundaries.md:13`）已按“0.1.1 现状 / v0.2 目标”区分；`store-launch.md:22` 第 11 项已补 v0.2 发布时的同步动作。 | 无       |
| C4  | 通过 | PRD D1/D2/D3（`prd-pdf-epub.md:72,74,76`）与 R1 结论一致：缓存键不加 source/page/chapter 维度（`prd-pdf-epub.md:59`、`tech-boundaries.md:252-288`），PDF 换行在 adapter 内处理（`prd-pdf-epub.md:76`），去重不伪造 `sourceUrl`（`prd-pdf-epub.md:74`）。`prd-pdf-epub.md:61` 的“不红现有 spec”以“不新增必填字段、不改三参签名”为条件；`test-baseline.md:92-107` 的 5 个“契约变更才红”是条件句，条件已写清。`test-baseline.md:95` 的“需改夹具”与 PRD 的“追加章节边界用例”措辞可统一，但不影响契约结论。 | 建议 delta 统一措辞（非阻塞） |
| C5  | 通过 | `store-launch.md:104-128` 保留 MIT、只对云端 TTS/同步/支持等服务收费、代码本体不闭源、当前商店不出现付费字样；`roadmap.md:7,70,102` 明确 MIT、Freemium 只预留不实现、不开启商业化流程。两者不矛盾。 | 无       |
| C6  | 通过 | 复验 `roadmap.md`：v0.2 版本治理 `:31` 为“待补（v0.2 设计轮）”；v0.3 四行 `:47-50` 分别为“待补（v0.3 设计轮）”/`ux-boundaries.md` B2、B3/B1、B3/C1、C2；v0.4 四行 `:65-68` 均为“待补（v0.4 设计轮）”；v0.5 四行 `:82-85` 均为“待补（v0.5 设计轮）”；v1.0 四行 `:99-102` 均为“待补（v1.0 设计轮）”。每行都有章节号或“待补”，不再留空。 | 无       |
| C7  | 通过 | 抽查 6 处：`src/core/extraction/pdf/`、`src/core/extraction/epub/` 当前不存在，但 `prd-pdf-epub.md:53,55` 明确标“新增”，`roadmap.md:27-28` 已改用 `pdf/`、`epub/` 并指向 PRD §3.1；`tests/unit/workbench/document-import.test.tsx` 不存在，但 `prd-pdf-epub.md:23,209` 明确标“待新增”；`src/services/article-service.ts`、`src/core/playback/playback-controller.ts`、`src/utils/error-messages.ts` 均存在。6/6 满足“存在或明确标待新增”，旧的 `pdf-reader.ts`/`epub-reader.ts` 失效路径已消除。 | 无       |
| C8  | 通过 | 抽 10 段：`roadmap.md:13`（价值闭环）、`:17-19`（三个断裂点，带文件行号）、`:33`（明确不做）、`prd-pdf-epub.md:9`（目标含输入/动作/结果）、`test-baseline.md:28`（历史基线对比）、`:111`（无 extraction spec 的证据）、`ux-boundaries.md:5`（设计原则，可执行约束）、`store-launch.md:60`（single purpose，18 词）、`:179`（一句话钩子）、`:183`（发布标题）。其中 7 段有可执行信息，3 段是营销/愿景：`roadmap.md:13`、`store-launch.md:179`、`store-launch.md:183`。这三句不构成 P0，但不应进入 PRD/验收。 | 无（GTM 文案保留） |

## 3 必须修的问题（P0）与建议修（P1）

### P0（阻塞 signoff）

无。

### P1（阻塞 signoff）

无。

### 复验关闭项

1. **C6 路线图可追溯性（charlie `e8ee97c`）**：已加“对应文档/章节”列，v0.3~v1.0 无落点的行统一写“待补（vX 设计轮）”。
2. **C7 落点路径（charlie `e8ee97c` + delta `00b4d13`）**：roadmap 的 PDF/EPUB 路径已对齐 PRD 的 `src/core/extraction/pdf/`、`src/core/extraction/epub/`；PRD 的测试路径已标“待新增”。
3. **C3 商店版本同步（delta `00b4d13`）**：`store-launch.md:22` 第 11 项已把 v0.2 的 150→116 同步写成发布门禁。

### 剩余非阻塞建议

1. **C4 夹具措辞（delta，低优先级）**：`test-baseline.md:95` 说 D1 需要“改夹具”，`prd-pdf-epub.md:61,217` 说“不改现有断言、只追加兼容用例”。建议改成“新增多章节夹具，不改既有 ordinal/session 断言”，避免实现者误以为要重写 playback-controller 测试。

## 4 三条给用户的产品判断

1. **v0.2 的真正风险在“单 Article + 全文 ordinal”与现有播放恢复/缓存的耦合，不在 PDF 解析本身。** 先用 3 页 PDF + 3 章 EPUB 做纵向切片，验证导入、分句、首句播放、关闭重开恢复、章节边界五件事，再谈多角色和 Provider。
2. **Chrome 116 降级是低成本高回报，但必须三处同源：manifest、CI 断言、商店文案。** 当前 0.1.1 写 150+ 没问题；第 11 项已把 v0.2 的同步动作写进发布门禁，下一步只需在 v0.2 发布时执行。
3. **多角色、第二 Provider、站点规则、i18n 已在路线图标“待补”，但仍无 PRD/UX 落点。** 在 v0.2 前不要把“预留”写成“即将上线”；对外只说已验收的 PDF/EPUB、116 降级和冷启动恢复，能减少“路线图当承诺”的预期落差。

## 附录：v0.2.0 任务单交叉核对

> 核对对象：`v0.2.0-tasks.md`（fc34876）、`v0.2.0-preflight.md`（155377a）、`tech-boundaries.md`。只核对，不改任务单。

### X1 pdfjs-dist 版本锁定：冲突

- preflight `v0.2.0-preflight.md:37-50,195`：`pdfjs-dist` 6.5.438 的 legacy 构建仍直接调用 `Promise.withResolvers`（Chrome 119+），116 加载即 `TypeError`，必须锁 `4.0.379`；P7 第 1 项为此列 0.5 天。
- tasks `v0.2.0-tasks.md:42` 的 T-04 只写“用 pdf.js”，没有版本；`:49` 的 T-11 worker 没有版本；`:45` 的 T-07 只改 Chrome 150→116；`:201-202` 仍写 `pdfjs-dist/legacy/...`，未锁 `4.0.379`；DoD `:20` 没有 116 导入 PDF 的冒烟。
- 补：T-04 第 42 行/详设 `:188-225` 加“`package.json` 锁 `pdfjs-dist@4.0.379`，禁止 `^`/`latest`”；T-11 第 49 行指定同一版本；T-07 或 DoD 第 20 行加“116 导入 PDF 不出现 `Promise.withResolvers` TypeError”。另 T-04 的 `legacy/` 路径与 preflight 推荐的 `build/` 路径（`:70-74`）需统一。需要 charlie 补。

### X2 T-01 落点：一致

- tasks `v0.2.0-tasks.md:39` 的 T-01 落点为 `playback-controller.ts`；详设 `:78-82` 指 `restoreFromStorage()` `:73`、`run()` `:260`、`requestOffscreenPlay` `:308`；改法 `:86-88` 在 `:307` 前 `ensureOffscreen(signal)`，并在 `restoreFromStorage()` 对 `playing` 且 Offscreen 不在的会话降级。
- tech-boundaries `:93-95` 同结论：`restoreFromStorage()` `:73-131`，`run()` 只在 `startExclusive()` `:206` 调过 `ensureOffscreen()`，`requestOffscreenPlay` `:308`；建议在 `run()` 发 play 前补 `ensureOffscreen(signal)`。
- 结论一致；tasks 多出的 `playing` 降级是补充，不是冲突。无需补。

### X3 27.5 人日与 4 周 × 2 人：冲突（排期口径）

- tasks `:70` 合计 27.5 人日；`:274` 写“2 人 × 20 天 = 40 人日；开发 27.5，其余为评审、联调、回归与缓冲”。
- 排期表 `:278-281` 实际分配为 W1 4+4=8、W2 4+4=8、W3 3.5+4=7.5、W4 4.5+3.5=8，合计 **31.5 人日**，不是 27.5；差额 4.0 藏在 W4 的“T-26 联调、全量回归、发布门禁（4.5）”里，未标为 overhead。
- 40 名义容量下 31.5 已排、缓冲 8.5；按 80% 实际可用（32 人日）只剩 **0.5 人日**缓冲，无法吸收 preflight `:201-203` 的 116 真机回归 1 天外部依赖。
- 补：tasks `:274` 改成“开发 27.5 + 发布/回归 4.0 = 31.5 已排；40 名义容量，按 80% 可用 32，缓冲 0.5”；或把 W4 4.5 拆成 T-26 1.0 + 发布 3.5，并明确 31.5。需要 charlie 补。

### X4 P4 五个会红 spec 与 T-03 验收：冲突

- preflight `:137-149` 列了 5 个 spec 的新增 `it`：`cache-key`、`lifecycle`、`playback-controller`、`article-service`、`history-repository`；第 4 条要等 D2 落地。
- tasks `:41` 的 T-03 验收只写“5 个契约 spec 仍绿”，对应测试只列新增 `article-input-source-types.test.ts`；详设 `:184-186` 也只说“原样通过”，没有 P4 五条新增 `it`。
- 补：T-03 第 41 行验收加“P4 五条新增 it 落地”；对应测试列五个 spec；`article-service` 用例依赖 T-14/D2（`:52`）。需要 charlie + delta 补。
