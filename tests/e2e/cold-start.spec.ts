import { test, expect } from "./fixtures";
import {
  createArticle,
  seedProviderConfig,
  startPlayback,
  waitForPlaybackStatus,
} from "./fixtures";

/**
 * MV3 Service Worker 冷启动恢复。
 *
 * 播放中的会话会在音频结束后自然进入 completed，那不属于"恢复"。
 * 真正需要恢复的是**暂停中**的会话：SW 休眠后，用户点继续，
 * 后台应从 chrome.storage.session 恢复并重新加载当前句。
 *
 * 本用例验证的正是这条路径：先播放、再暂停、等 SW 休眠、再唤醒。
 */
test.describe("Service Worker 冷启动恢复", () => {
  test("暂停会话在 SW 休眠后被恢复", async ({ workbench }) => {
    await seedProviderConfig(workbench);
    const { articleId } = await createArticle(
      workbench,
      "冷启动恢复测试需要足够长的正文，确保分句与合成阶段能完成，随后才能验证会话接管。",
    );
    await startPlayback(workbench, articleId, 0);
    await waitForPlaybackStatus(workbench, ["playing"]);

    // 暂停，避免整篇在休眠等待期内读完。
    await workbench.getByTestId("player-toggle").click();
    await waitForPlaybackStatus(workbench, ["paused"]);

    // 让 SW 空闲回收。期间不发任何消息。
    await workbench.waitForTimeout(35_000);

    // 唤醒后台，确认暂停会话仍然存在。
    const state = await waitForPlaybackStatus(workbench, ["paused", "playing", "loading"]);
    expect(state.status).not.toBe("idle");
    expect(state.status).not.toBe("completed");

    const session = await workbench.evaluate(async () => {
      const result = await chrome.storage.session.get("reader:activePlayback");
      return result["reader:activePlayback"] as
        { articleId?: string; sessionId?: string; status?: string } | undefined;
    });
    expect(session?.articleId).toBe(articleId);
    expect(session?.sessionId).toBeTruthy();
  });
});
