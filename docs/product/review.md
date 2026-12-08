# R3 产品文档评审（Echo）

> 评审对象：`legion/charlie` + `legion/delta` 合并后的 `docs/product/` 六份文档
> 基线：`0.1.1`（`package.json:3`）｜评审分支：`legion/echo`｜日期：2026-12-09
> 方法：先跑测试，再逐项核对；只读合并，不改 charlie / delta 的文档。

## 0 结论

**有条件通过。** 当前 `0.1.1` 发布口径与 v0.2 的 PDF/EPUB 技术方向一致，测试基线可复现；未发现阻塞发布的 P0。C6（路线图到 PRD/UX 的可追溯性）和 C7（落点路径）不通过，属于 v0.2 启动前必须补齐的 P1，不退回重写。

- 通过：C1、C2、C3、C4、C5、C8（6/8）
- 不通过：C6、C7（2/8）
- 存疑：无
- P0：0 条；P1：3 条

## 1 `pnpm test` 原文证据

命令：`pnpm test`（Echo worktree，Vitest 2.1.9；先执行 `pnpm install --offline --frozen-lockfile`）

```text
 Test Files  29 passed (29)
      Tests  156 passed (156)
   Duration  4.81s (transform 7.12s, setup 0ms, collect 10.81s, tests 3.35s, environment 7.93s, prepare 8.19s)
```

结论：29 文件 / 156 用例全部通过，与 `docs/product/test-baseline.md:9,22-24` 的 29/156 一致。首次在空 worktree 直接跑 `pnpm test` 因缺 `node_modules` 失败（`vitest: command not found`），安装依赖后复跑通过；这是环境准备问题，不是测试失败。

## 2 C1~C8 逐条结论

| 项  | 结论   | 证据                                                                                                                                                                                                 | 需要谁改 |
| --- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| C1  | 通过   | 六份文档基线均为 `0.1.1`：`tech-boundaries.md:3`、`roadmap.md:3`、`test-baseline.md:3`、`prd-pdf-epub.md:3`、`store-launch.md:3`；目标版本为 v0.2.0~v1.0.0：`roadmap.md:23,43,61,78,95`。未把 `0.1.0` 当现状；`roadmap.md:190` 明确把 README/docs 中的旧 `0.1.0` 字面量列为待修文案。 | 无       |
| C2  | 通过   | `test-baseline.md:9` 与 `:22-24` 为 29/156；`:31-49` 逐文件表相加为 156（左列 96 + 右列 60），文件数 29；`prd-pdf-epub.md:197`、`store-launch.md:19,300` 均引用 29/156；`roadmap.md` 不另引用测试数。未发现互相矛盾的数字。 | 无       |
| C3  | 通过   | 权限逐条对应 `wxt.config.ts:34-35`：`storage`、`activeTab`、`scripting`、`offscreen`、`optional_host_permissions (http://*/*, https://*/*)`，见 `store-launch.md:29-52`；无多写或少写。版本现状 `minimum_chrome_version: "150"`（`wxt.config.ts:25`、`test-baseline.md:177`）与目标 116（`roadmap.md:23,29`、`ux-boundaries.md:13`）已按“0.1.1 现状 / v0.2 目标”区分。 | 建议 charlie 补一条 v0.2 发布时同步商店描述的 P1，见第 3 节 |
| C4  | 通过   | PRD D1/D2/D3（`prd-pdf-epub.md:72,74,76`）与 R1 结论一致：缓存键不加 source/page/chapter 维度（`prd-pdf-epub.md:59`、`tech-boundaries.md:252-288`），PDF 换行在 adapter 内处理（`prd-pdf-epub.md:76`），去重不伪造 `sourceUrl`（`prd-pdf-epub.md:74`）。`prd-pdf-epub.md:61` 的“不红现有 spec”以“不新增必填字段、不改三参签名”为条件；`test-baseline.md:92-107` 的 5 个“契约变更才红”是条件句，条件已写清。`test-baseline.md:95` 的“需改夹具”与 PRD 的“追加章节边界用例”措辞需统一，见 P1。 | 建议 delta 统一“改夹具/追加用例”的措辞 |
| C5  | 通过   | `store-launch.md:104-128` 保留 MIT、只对云端 TTS/同步/支持等服务收费、代码本体不闭源、当前商店不出现付费字样；`roadmap.md:7,70,102` 明确 MIT、Freemium 只预留不实现、不开启商业化流程。两者不矛盾。 | 无       |
| C6  | 不通过 | roadmap 的 v0.3~v1.0 多项在 PRD/ux-boundaries 中无对应落点：v0.2 版本治理（`roadmap.md:31`）；v0.3 多角色（`:47`）；v0.4 Provider capabilities/第二 Provider/统一契约/Freemium 扩展位（`:65-68`）；v0.5 站点规则/回退/商店资料/i18n（`:82-85`）；v1.0 契约/矩阵/发布/MIT（`:99-102`）。v0.3 的缓存面板、85% 水位、首句优先在 `ux-boundaries.md:65-73,83-89,137` 有落点，不算缺失。 | charlie + delta |
| C7  | 不通过 | 随机抽 8 处落点（`shuf -n 8`）并用 `test -e` 验证：`scripts/verify-package.mjs`、`docs/`、`tests/real-tts/release-zip.spec.ts`、`src/core/playback/playback-controller.ts`、`src/utils/error-messages.ts`、`public/_locales/` 存在（6/8）；`tests/unit/workbench/document-import.test.tsx`（`prd-pdf-epub.md:23`）与 `src/core/extraction/pdf-reader.ts`（`roadmap.md:27`）不存在（2/8）。两者都是计划新增，但 roadmap 的路径与 PRD 的 `src/core/extraction/pdf/`（`prd-pdf-epub.md:53`）不一致；EPUB 同样存在 `epub-reader.ts` 与 `src/core/extraction/epub/` 的路径分歧（`roadmap.md:28`、`prd-pdf-epub.md:55`）。 | charlie + delta |
| C8  | 通过   | 抽 10 段：`roadmap.md:13`（价值闭环）、`:17-19`（三个断裂点，带文件行号）、`:33`（明确不做）、`prd-pdf-epub.md:9`（目标含输入/动作/结果）、`test-baseline.md:28`（历史基线对比）、`:111`（无 extraction spec 的证据）、`ux-boundaries.md:5`（设计原则，可执行约束）、`store-launch.md:60`（single purpose，18 词）、`:179`（一句话钩子）、`:183`（发布标题）。其中 7 段有可执行信息，3 段是营销/愿景：`roadmap.md:13`、`store-launch.md:179`、`store-launch.md:183`。这三句不构成 P0，但不应进入 PRD/验收。 | 无（GTM 文案保留） |

## 3 必须修的问题（P0）与建议修（P1）

### P0（阻塞 signoff）

无。

### P1（v0.2 启动前补齐）

1. **C6 路线图可追溯性（charlie + delta）**
   - 在 `roadmap.md` 每个版本项增加“对应 PRD/UX 章节”列；没有对应章节的写“待补 PRD/UX”，不要留空。
   - 具体缺失项：v0.2 版本治理；v0.3 多角色；v0.4 四项 Provider 工作；v0.5 四项站点规则/商店/i18n；v1.0 四项契约/矩阵/发布/MIT。
   - 不需要现在为 v0.3~v1.0 写完整 PRD；先把“未定义”显式标出来，避免路线图被当成已承诺规格。

2. **C7 落点路径统一（charlie + delta）**
   - `roadmap.md:27` 的 `src/core/extraction/pdf-reader.ts` 与 `prd-pdf-epub.md:53` 的 `src/core/extraction/pdf/` 二选一；EPUB 同理（`roadmap.md:28` 的 `epub-reader.ts` vs `prd-pdf-epub.md:55` 的 `src/core/extraction/epub/`）。
   - 计划新增的路径统一写成 `[落点: 新增 ...]`，或加“待创建”标记；否则 `test -f` 会持续报缺失，评审无法区分“失效引用”和“计划新增”。
   - `tests/unit/workbench/document-import.test.tsx` 在 PRD 中是新增测试，建议同样标“新增”。

3. **C3 商店文案与 116 目标同步（charlie）**
   - `store-launch.md:166,187,197` 写 Chrome 150+ 是 `0.1.1` 的正确现状；`ux-boundaries.md:54` 要求 v0.2 的 CWS 描述写 116。建议在 `store-launch.md` 的发布清单加一条：“v0.2.0 发布时把商店描述/截图中的 150+ 改为 116+，与 `minimum_chrome_version` 一致。”
   - 这样不需要改当前文案，也不会在 v0.2 漏改。

4. **C4 夹具措辞（delta，低优先级）**
   - `test-baseline.md:95` 说 D1 需要“改夹具”，`prd-pdf-epub.md:61,217` 说“不改现有断言、只追加兼容用例”。建议改成“新增多章节夹具，不改既有 ordinal/session 断言”，避免实现者误以为要重写 playback-controller 测试。

## 4 三条给用户的产品判断

1. **v0.2 的真正风险在“单 Article + 全文 ordinal”与现有播放恢复/缓存的耦合，不在 PDF 解析本身。** 先用 3 页 PDF + 3 章 EPUB 做纵向切片，验证导入、分句、首句播放、关闭重开恢复、章节边界五件事，再谈多角色和 Provider。
2. **Chrome 116 降级是低成本高回报，但必须三处同源：manifest、CI 断言、商店文案。** 当前 0.1.1 写 150+ 没问题；如果 v0.2 只改代码不改商店描述，用户会看到“116 可用”与“150+ 要求”并存。
3. **多角色、第二 Provider、站点规则、i18n 目前只有路线图级承诺，没有 PRD/UX 落点。** 在 v0.2 前不要把“预留”写成“即将上线”；对外只说已验收的 PDF/EPUB、116 降级和冷启动恢复，能减少“路线图当承诺”的预期落差。
