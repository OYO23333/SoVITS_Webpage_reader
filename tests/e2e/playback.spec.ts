import { test, expect } from "./fixtures";
import {
  createArticle,
  seedProviderConfig,
  sendExtensionMessage,
  setMockTts,
  startPlayback,
  waitForPlaybackStatus,
  waitForSpeechRequestsToSettle,
} from "./fixtures";

/**
 * 播放链路的端到端断言：
 * 合成 -> playing -> 暂停/继续 -> 停止 -> 停止后不再自行恢复。
 * 覆盖单元测试 mock 不到的 Offscreen + 真实消息路由组合。
 */
test.describe("播放控制", () => {
  test("暂停、继续、停止的状态转换", async ({ workbench }) => {
    await seedProviderConfig(workbench);
    const { articleId } = await createArticle(
      workbench,
      "第一句话用来开始播放。第二句话用来验证暂停后仍然保留会话。",
    );
    await startPlayback(workbench, articleId, 0);
    await waitForPlaybackStatus(workbench, ["playing"]);

    const toggle = workbench.getByTestId("player-toggle");
    await toggle.click();
    await waitForPlaybackStatus(workbench, ["paused"]);

    await toggle.click();
    await waitForPlaybackStatus(workbench, ["playing"]);

    await workbench.getByTestId("player-stop").click();
    const stopped = await waitForPlaybackStatus(workbench, ["stopped", "ready", "idle"]);
    expect(["stopped", "ready", "idle"]).toContain(stopped.status);

    // 停止后不应再自动回到 playing。
    await workbench.waitForTimeout(1_500);
    const after = await waitForPlaybackStatus(workbench, ["stopped", "ready", "idle"]);
    expect(after.status).not.toBe("playing");
  });

  test("下一句推进到 ordinal 1", async ({ workbench }) => {
    await seedProviderConfig(workbench);
    const { articleId, segmentCount } = await createArticle(
      workbench,
      "第一句话用于推进测试，长度足够形成单独分段。第二句话是下一句，应该能被 next 抵达。",
    );
    expect(segmentCount).toBeGreaterThanOrEqual(2);
    await startPlayback(workbench, articleId, 0);
    await waitForPlaybackStatus(workbench, ["playing"]);

    await workbench.getByTestId("player-next").click();
    // 点击瞬间状态仍是 playing/ordinal 0，必须等序号真正推进。
    await expect
      .poll(
        async () =>
          (await sendExtensionMessage<{ currentOrdinal: number }>(workbench, "playback/get"))
            .currentOrdinal,
        { timeout: 10_000 },
      )
      .toBeGreaterThanOrEqual(1);
  });

  test("缓存命中时第二次启动不再新增 speech 请求", async ({ workbench, mockState }) => {
    await seedProviderConfig(workbench);
    const { articleId } = await createArticle(
      workbench,
      "缓存命中测试的正文需要足够长，才能稳定生成一个或多个分段用于合成。",
    );

    await startPlayback(workbench, articleId, 0);
    await waitForPlaybackStatus(workbench, ["playing"]);
    // 预取会为后续分段并行合成，这里记录真实基线，不假设只有 1 次请求。
    const baseline = await waitForSpeechRequestsToSettle(workbench, mockState);
    expect(baseline).toBeGreaterThanOrEqual(1);

    await workbench.getByTestId("player-stop").click();
    await waitForPlaybackStatus(workbench, ["stopped", "ready", "idle"]);

    // 同一篇、同一句，第二次启动应直接命中 audioCache，不再新增请求。
    await startPlayback(workbench, articleId, 0);
    await waitForPlaybackStatus(workbench, ["playing"]);
    expect(await waitForSpeechRequestsToSettle(workbench, mockState)).toBe(baseline);
  });

  test("合成请求挂起时停止可恢复，重新提取朗读进入新会话", async ({ workbench, mockState }) => {
    await seedProviderConfig(workbench);
    const first = await createArticle(workbench, "挂起的第一篇正文用于停止恢复测试。");
    await setMockTts({ pauseSpeech: true });
    await startPlayback(workbench, first.articleId);
    await expect.poll(async () => (await mockState()).speechRequests).toBeGreaterThanOrEqual(1);
    await waitForPlaybackStatus(workbench, ["loading"]);

    // 这里故意不释放旧 HTTP 请求：扩展必须自己 abort，不能依赖服务端响应。
    await workbench.getByTestId("player-stop").click();
    await waitForPlaybackStatus(workbench, ["stopped"]);
    await setMockTts({ pauseSpeech: false });
    const baseline = (await mockState()).speechRequests;
    const second = await createArticle(workbench, "重新提取的第二篇正文用于恢复朗读测试。");
    await startPlayback(workbench, second.articleId);
    const state = await waitForPlaybackStatus(workbench, ["playing"]);
    expect(state.status).toBe("playing");
    // 预取会并发合成多句，只断言新会话确实发起了新的合成请求。
    expect((await mockState()).speechRequests).toBeGreaterThan(baseline);
  });

  test("历史为 0 且音频清空后，已有正文直接重新合成", async ({ workbench, mockState }) => {
    await seedProviderConfig(workbench);
    const { articleId } = await createArticle(workbench, "保留正文并清空音频后应重新合成。");
    await startPlayback(workbench, articleId);
    await waitForPlaybackStatus(workbench, ["playing"]);
    await workbench.getByTestId("player-stop").click();
    await waitForPlaybackStatus(workbench, ["stopped"]);
    const baseline = await waitForSpeechRequestsToSettle(workbench, mockState);

    await workbench.getByRole("button", { name: "声音设置" }).click();
    await workbench.getByLabel("历史记录条数（0–50）").fill("0");
    await workbench.getByLabel("历史记录条数（0–50）").blur();
    await expect(workbench.getByRole("status")).toContainText("历史记录已关闭");
    await workbench.getByRole("button", { name: "清空音频缓存" }).click();
    await expect(workbench.getByRole("status")).toContainText("音频缓存已清空");

    // 使用保留的 articleId，不调用 article/create；清缓存后必须重新合成。
    await startPlayback(workbench, articleId);
    await waitForPlaybackStatus(workbench, ["playing"]);
    expect((await mockState()).speechRequests).toBeGreaterThan(baseline);
  });

  test("播放中清缓存后，暂停恢复会重新合成而不是无声恢复旧实例", async ({
    workbench,
    mockState,
  }) => {
    await seedProviderConfig(workbench);
    const { articleId } = await createArticle(workbench, "清空缓存后暂停恢复必须重新合成。");
    await startPlayback(workbench, articleId);
    await waitForPlaybackStatus(workbench, ["playing"]);
    await sendExtensionMessage(workbench, "playback/control", { action: "pause" });
    await waitForPlaybackStatus(workbench, ["paused"]);
    const baseline = (await mockState()).speechRequests;
    await sendExtensionMessage(workbench, "cache/clear");
    await sendExtensionMessage(workbench, "playback/control", { action: "resume" });
    await waitForPlaybackStatus(workbench, ["playing"]);
    await expect.poll(async () => (await mockState()).speechRequests).toBeGreaterThan(baseline);
  });

  test("真实 Offscreen 被关闭后继续，重建并从原句播放", async ({ workbench, offscreen }) => {
    await seedProviderConfig(workbench);
    const { articleId } = await createArticle(workbench, "Offscreen 关闭后继续应重新创建并播放。");
    await startPlayback(workbench, articleId);
    await waitForPlaybackStatus(workbench, ["playing"]);
    await sendExtensionMessage(workbench, "playback/control", { action: "pause" });
    await waitForPlaybackStatus(workbench, ["paused"]);
    expect(await offscreen.close()).toBe(true);
    await sendExtensionMessage(workbench, "playback/control", { action: "resume" });
    await waitForPlaybackStatus(workbench, ["playing"]);
  });

  test("服务不可达时进入 error 并给出可定位错误", async ({ workbench }) => {
    // 指向一个没有监听的端口，确认错误路径不会把扩展卡在 loading。
    await seedProviderConfig(workbench, "http://127.0.0.1:19999/v1");
    const { articleId } = await createArticle(
      workbench,
      "服务不可达测试需要有足够长的正文，确保进入合成阶段而不是停在参数校验。",
    );
    await startPlayback(workbench, articleId, 0);
    const state = await waitForPlaybackStatus(workbench, ["error"], 30_000);
    expect(state.status).toBe("error");
    await expect(workbench.getByRole("alert")).toBeVisible();
  });
});
