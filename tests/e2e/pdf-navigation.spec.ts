import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  createArticle,
  seedProviderConfig,
  sendExtensionMessage,
  startPlayback,
  waitForPlaybackStatus,
} from "./fixtures";
import { buildPdf } from "../unit/extraction/pdf/make-pdf";

/**
 * 真实回归（v0.2.0）：文章 A 正在播放时导入 PDF B 并跳页，
 * jumpToPage 曾只判断 progress.status，没校验 progress.articleId，
 * 于是把后台播放切到了 B 的第 N 页。
 *
 * 修复位置：src/entrypoints/workbench/App.tsx 的 jumpToPage。
 * 期望：跳页只移动本地高亮，后台会话仍属于 A，且不产生新的语音请求。
 */
test("另一篇文章正在播放时，导入 PDF 后跳页不得启动该 PDF 的播放", async ({
  workbench,
  mockState,
}) => {
  await seedProviderConfig(workbench);
  const longText = Array.from(
    { length: 15 },
    (_, index) => `第${index + 1}句用于保持播放状态足够长。`,
  ).join("");
  const { articleId } = await createArticle(workbench, longText);
  await startPlayback(workbench, articleId);
  await waitForPlaybackStatus(workbench, ["playing"]);

  const before = await sendExtensionMessage<{ articleId?: string }>(workbench, "playback/get");
  expect(before.articleId).toBe(articleId);

  await importPdfFixture(workbench);

  await workbench.getByTestId("pdf-page-input").fill("3");
  await workbench.getByTestId("pdf-page-jump").click();
  await workbench.waitForTimeout(1_500);

  // 跳页不得把播放切到刚导入的 PDF：后台仍应属于原文章。
  const after = await sendExtensionMessage<{ articleId?: string }>(workbench, "playback/get");
  expect(after.articleId).toBe(before.articleId);
  // 本地高亮仍然移动到了 PDF 第 3 页；第 2 页是空白页，第 3 页首句 ordinal 为 1。
  await expect(workbench.locator('[data-testid="segment-item"].active')).toHaveAttribute(
    "data-page",
    "3",
  );
  // 没有为 PDF 触发合成：请求文本里不应出现只属于 PDF 的句子。
  const requested = (await mockState()).speechInputs.join("\n");
  expect(requested).not.toContain("Page one introduces");
  expect(requested).not.toContain("Page three contains");
});

/** 生成三页带文本层的 PDF（第二页留空），通过工作台的真实文件输入导入。 */
async function importPdfFixture(page: Page): Promise<void> {
  const pdf = buildPdf(
    [
      { lines: ["Page one introduces the reading experience."] },
      { blank: true },
      { lines: ["Page three contains the navigation target."] },
    ],
    { title: "PDF Cross Article Test" },
  );
  await page.getByTestId("workbench-pdf-input").setInputFiles({
    name: "cross-article.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(pdf),
  });
  await expect(page.getByTestId("workbench-notice")).toContainText("已导入", {
    timeout: 30_000,
  });
}
