import { test, expect } from "./fixtures";
import {
  createArticle,
  seedProviderConfig,
  startPlayback,
  waitForPlaybackStatus,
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
    const state = await waitForPlaybackStatus(workbench, ["playing"]);
    expect(state.currentOrdinal).toBeGreaterThanOrEqual(1);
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
    await workbench.waitForTimeout(1_500);
    const baseline = (await mockState()).speechRequests;
    expect(baseline).toBeGreaterThanOrEqual(1);

    await workbench.getByTestId("player-stop").click();
    await waitForPlaybackStatus(workbench, ["stopped", "ready", "idle"]);

    // 同一篇、同一句，第二次启动应直接命中 audioCache，不再新增请求。
    await startPlayback(workbench, articleId, 0);
    await waitForPlaybackStatus(workbench, ["playing"]);
    await workbench.waitForTimeout(800);
    expect((await mockState()).speechRequests).toBe(baseline);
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
