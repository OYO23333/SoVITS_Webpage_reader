import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  createArticle,
  seedProviderConfig,
  sendExtensionMessage,
  startPlayback,
  waitForPlaybackStatus,
  waitForSpeechRequestsToSettle,
} from "./fixtures";
import { buildPdf } from "../unit/extraction/pdf/make-pdf";

const EXTENSION_DIR = resolve(process.env.E2E_EXTENSION_DIR ?? ".output/chrome-mv3-e2e");

/**
 * v0.2.0 新增行为的 E2E 回归：
 * - 产物 manifest 的 Chrome 最低版本
 * - PDF 导入、页码徽标、跳页
 * - SW 被终止后从 UI 继续，必须有真实音频推进或明确错误，不能假 playing
 */

test.describe("v0.2.0 PDF 与冷启动", () => {
  test("产物 manifest 的 minimum_chrome_version 为 119", () => {
    const manifest = JSON.parse(readFileSync(resolve(EXTENSION_DIR, "manifest.json"), "utf8")) as {
      minimum_chrome_version?: string;
    };
    expect(manifest.minimum_chrome_version).toBe("119");
  });

  test("导入 PDF 后生成正文、分句与页码徽标", async ({ workbench }) => {
    await importPdfFixture(workbench);

    await expect(workbench.getByTestId("workbench-notice")).toContainText(
      "已导入《PDF Navigation Test》",
    );
    await expect(workbench.getByTestId("article-text")).toHaveValue(/Page one introduces/);
    await expect(workbench.getByTestId("article-text")).toHaveValue(/Page two continues/);

    const segments = workbench.getByTestId("segment-item");
    await expect(segments.first()).toBeVisible();
    const texts = await segments.allInnerTexts();
    expect(texts.join(" ")).toContain("Page one introduces");
    expect(texts.join(" ")).toContain("Page two continues");

    await expect(workbench.getByTestId("pdf-page-progress")).toContainText("第 1 / 2 页");
    await expect(
      workbench.locator('[data-testid="segment-item"][data-page="1"]').first(),
    ).toBeVisible();
    await expect(
      workbench.locator('[data-testid="segment-item"][data-page="2"]').first(),
    ).toBeVisible();
    await expect(workbench.getByTestId("pdf-page-input")).toBeVisible();
  });

  test("跳页只移动高亮，不自动开始播放", async ({ workbench, mockState }) => {
    await seedProviderConfig(workbench);
    await importPdfFixture(workbench);

    // 未播放：跳到第 2 页只改本地选中项，不能产生 TTS 请求。
    await workbench.getByTestId("pdf-page-input").fill("2");
    await workbench.getByTestId("pdf-page-jump").click();
    await expect(activeSegment(workbench)).toHaveAttribute("data-page", "2");
    await expect(workbench.getByTestId("playback-status")).not.toContainText("播放中");
    expect((await mockState()).speechRequests).toBe(0);

    // 播放后暂停再跳页：沿用暂停分支，只移动高亮，不新增语音请求。
    await workbench.getByTestId("workbench-start").click();
    await waitForPlaybackStatus(workbench, ["playing"]);
    await workbench.getByTestId("player-toggle").click();
    await waitForPlaybackStatus(workbench, ["paused"]);
    const baseline = await waitForSpeechRequestsToSettle(workbench, mockState);

    await workbench.getByTestId("pdf-page-input").fill("1");
    await workbench.getByTestId("pdf-page-jump").click();
    await expect(activeSegment(workbench)).toHaveAttribute("data-page", "1");
    await workbench.waitForTimeout(1_000);
    expect(await waitForSpeechRequestsToSettle(workbench, mockState)).toBe(baseline);
    await expect(workbench.getByTestId("playback-status")).not.toContainText("播放中");
  });

  test("暂停后跳页再继续，从目标页开始且高亮不回跳", async ({ workbench }) => {
    await seedProviderConfig(workbench);
    await importPdfFixture(workbench);

    await workbench.getByTestId("workbench-start").click();
    await waitForPlaybackStatus(workbench, ["playing"]);
    await workbench.getByTestId("player-toggle").click();
    await waitForPlaybackStatus(workbench, ["paused"]);

    await workbench.getByTestId("pdf-page-input").fill("2");
    await workbench.getByTestId("pdf-page-jump").click();
    const pageTwoFirst = workbench
      .locator('[data-testid="segment-item"][data-page="2"]')
      .first();
    await expect(pageTwoFirst).toHaveClass(/active/);
    const targetOrdinal = Number(await pageTwoFirst.getAttribute("data-ordinal"));

    await workbench.getByTestId("player-toggle").click();
    // 继续必须从跳转后的页开始；旧实现会回到暂停时的 ordinal，高亮闪回第 1 页。
    await expect
      .poll(
        async () =>
          (await sendExtensionMessage<{ currentOrdinal: number }>(workbench, "playback/get"))
            .currentOrdinal,
      )
      .toBeGreaterThanOrEqual(targetOrdinal);
    await expect(activeSegment(workbench)).toHaveAttribute("data-page", "2");
    await expect(activeSegment(workbench)).not.toHaveAttribute("data-page", "1");
  });

  test("终止 SW 后从 UI 继续，必须真实播放或给出明确错误", async ({ context, workbench }) => {
    await seedProviderConfig(workbench);
    // 15 句足够撑到暂停；2 句时 1.2s 的 WAV 很容易在点暂停前就播完。
    const longText = Array.from(
      { length: 15 },
      (_, index) => `冷启动第${index + 1}句用于保持播放状态足够长。`,
    ).join("");
    const { articleId } = await createArticle(workbench, longText);
    await startPlayback(workbench, articleId);
    await waitForPlaybackStatus(workbench, ["playing"]);
    await expect
      .poll(
        async () =>
          workbench.evaluate(async () => {
            const result = await chrome.storage.session.get("reader:activePlayback");
            return (result["reader:activePlayback"]?.segmentOffsetMs as number | undefined) ?? 0;
          }),
        { timeout: 10_000 },
      )
      .toBeGreaterThan(0);

    await workbench.getByTestId("player-toggle").click();
    await waitForPlaybackStatus(workbench, ["paused"]);
    const saved = await workbench.evaluate(async () => {
      const result = await chrome.storage.session.get("reader:activePlayback");
      const active = result["reader:activePlayback"] as
        { currentOrdinal?: number; segmentOffsetMs?: number } | undefined;
      return {
        ordinal: active?.currentOrdinal ?? 0,
        offset: active?.segmentOffsetMs ?? 0,
      };
    });

    const cdp = await context.newCDPSession(workbench);
    await cdp.send("ServiceWorker.enable");
    await cdp.send("ServiceWorker.stopAllWorkers");

    // 真实用户路径：点「继续」，消息会唤醒新的 SW。
    await workbench.getByTestId("player-toggle").click();
    const outcome = await waitForResumeOutcome(workbench, saved);

    if (outcome.kind === "error") {
      await expect(workbench.getByRole("alert")).toBeVisible();
      await expect(workbench.getByRole("alert")).not.toHaveText("");
    } else {
      // 状态为 playing/completed 时必须有真实推进，不能只翻状态不发声。
      expect(outcome.advanced).toBe(true);
    }
  });
});

function activeSegment(page: Page) {
  return page.locator('[data-testid="segment-item"].active');
}

/** 生成两页带文本层的 PDF，通过工作台的真实文件输入导入。 */
async function importPdfFixture(page: Page): Promise<void> {
  const pdf = buildPdf(
    [
      {
        lines: [
          "Page one introduces the reading experience.",
          "This sentence belongs to the first page only.",
        ],
      },
      {
        lines: [
          "Page two continues with navigation details.",
          "This sentence belongs to the second page only.",
        ],
      },
    ],
    { title: "PDF Navigation Test" },
  );
  await page.getByTestId("workbench-pdf-input").setInputFiles({
    name: "navigation-test.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(pdf),
  });
  await expect(page.getByTestId("workbench-notice")).toContainText("已导入", {
    timeout: 30_000,
  });
}

interface ResumeOutcome {
  kind: "playing" | "completed" | "error";
  advanced: boolean;
  detail: string;
}

/**
 * 终止 SW 后点击继续，只有两种可接受结果：
 * 1) 明确错误提示；2) 真实播放推进（偏移或句序号超过暂停点）。
 * 状态显示 playing 但偏移不前进，判定为假 playing。
 */
async function waitForResumeOutcome(
  page: Page,
  saved: { ordinal: number; offset: number },
): Promise<ResumeOutcome> {
  const deadline = Date.now() + 20_000;
  let last = { status: "unknown", ordinal: -1, offset: -1 };

  while (Date.now() < deadline) {
    const snapshot = await page.evaluate(async () => {
      const alertText = document.querySelector('[role="alert"]')?.textContent?.trim() ?? "";
      try {
        const response = (await chrome.runtime.sendMessage({
          protocolVersion: 1,
          type: "playback/get",
          requestId: crypto.randomUUID(),
          payload: undefined,
        })) as {
          ok: boolean;
          data?: { status?: string; currentOrdinal?: number; error?: string };
        };
        const stored = await chrome.storage.session.get("reader:activePlayback");
        const active = stored["reader:activePlayback"] as
          { currentOrdinal?: number; segmentOffsetMs?: number } | undefined;
        return {
          status: response?.data?.status ?? "unknown",
          ordinal: active?.currentOrdinal ?? -1,
          offset: active?.segmentOffsetMs ?? -1,
          error: response?.data?.error ?? "",
          alertText,
        };
      } catch (error) {
        return {
          status: "unreachable",
          ordinal: -1,
          offset: -1,
          error: String(error),
          alertText,
        };
      }
    });

    last = snapshot;
    if (snapshot.status === "error" || (snapshot.status !== "playing" && snapshot.alertText)) {
      return {
        kind: "error",
        advanced: false,
        detail: snapshot.error || snapshot.alertText,
      };
    }
    const advanced = snapshot.ordinal > saved.ordinal || snapshot.offset > saved.offset + 50;
    if (snapshot.status === "completed") {
      return { kind: "completed", advanced: true, detail: "播放完成" };
    }
    if (snapshot.status === "playing" && advanced) {
      return { kind: "playing", advanced: true, detail: "偏移已推进" };
    }
    await page.waitForTimeout(250);
  }

  throw new Error(
    `终止 SW 后继续未产生真实播放：最后状态 ${last.status}，` +
      `ordinal=${last.ordinal}（暂停时 ${saved.ordinal}），` +
      `offset=${last.offset}（暂停时 ${saved.offset}）`,
  );
}
