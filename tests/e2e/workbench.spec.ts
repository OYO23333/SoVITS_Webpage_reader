import { test, expect } from "./fixtures";
import {
  createArticle,
  seedProviderConfig,
  startPlayback,
  waitForPlaybackStatus,
  MOCK_TTS_BASE_URL,
} from "./fixtures";

test.describe("阅读工作台 smoke", () => {
  test("工作台、Popup 与设置入口可加载", async ({ workbench, extensionId, context }) => {
    await expect(workbench).toHaveTitle("阅读工作台");
    await expect(workbench.getByTestId("article-title")).toBeVisible();
    await expect(workbench.getByTestId("article-text")).toBeVisible();
    await expect(workbench.getByTestId("workbench-start")).toBeDisabled();

    // 独立 Options 已移除，设置由工作台接管。
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await expect(popup.getByRole("button", { name: "阅读工作台" })).toBeVisible();
    await expect(popup.getByRole("button", { name: "声音设置" })).toHaveCount(0);

    const options = await context.newPage();
    await options.goto(`chrome-extension://${extensionId}/workbench.html?tab=settings`);
    await expect(options.getByRole("heading", { name: "让文章听起来像你想要的" })).toBeVisible();
  });

  test("手动输入正文后保存并分句", async ({ workbench }) => {
    await workbench.getByTestId("article-title").fill("E2E 手动文章");
    await workbench
      .getByTestId("article-text")
      .fill(
        "第一段正文足够长，用来验证分句不会把整篇文章当成一句。它应该至少分成两句。\n\n" +
          "第二段继续补充内容，确保段落边界也被保留下来，不会被合并成同一句。",
      );

    await expect(workbench.getByTestId("workbench-start")).toBeEnabled();
    await workbench.getByTestId("workbench-save").click();

    // 保存后 SegmentList 会渲染，文章标题进入顶栏。
    await expect(workbench.getByTestId("segment-item").first()).toBeVisible();
    await expect(workbench.getByRole("heading", { name: "E2E 手动文章" })).toBeVisible();
    // 分句器会合并过短句子（minLength = 12），因此断言内容与存在性，不硬编码段数。
    const texts = await workbench.getByTestId("segment-item").allInnerTexts();
    expect(texts.length).toBeGreaterThanOrEqual(2);
    expect(texts.join("")).toContain("第二段继续补充内容");
  });

  test("mock TTS 合成后进入 playing 并产生缓存与请求", async ({ workbench, mockState }) => {
    await seedProviderConfig(workbench);
    const { articleId, segmentCount } = await createArticle(
      workbench,
      "这是第一句用于合成测试。这是第二句用于预取测试。这是第三句。",
    );
    expect(segmentCount).toBeGreaterThanOrEqual(2);

    const started = await startPlayback(workbench, articleId, 0);
    expect(started.sessionId).toBeTruthy();

    const state = await waitForPlaybackStatus(workbench, ["playing"]);
    expect(state.status).toBe("playing");
    expect(state.currentOrdinal).toBe(0);

    // mock 至少收到过一次 speech 请求，且请求体被扩展正确映射。
    await expect
      .poll(async () => (await mockState()).speechRequests, { timeout: 15_000 })
      .toBeGreaterThanOrEqual(1);
    // 计数先于 lastSpeechBody 写入，必须等请求体出现后再断言内容。
    await expect
      .poll(async () => (await mockState()).lastSpeechBody ?? "", { timeout: 15_000 })
      .toContain('"response_format":"wav"');
    const mock = await mockState();
    expect(mock.lastSpeechBody).toContain('"voice":"e2e-voice"');
    expect(mock.lastSpeechBody).not.toContain(MOCK_TTS_BASE_URL);

    // workbench 的播放状态区应反映同一状态。
    await expect(workbench.getByTestId("playback-status")).toContainText("播放中");
  });
});
