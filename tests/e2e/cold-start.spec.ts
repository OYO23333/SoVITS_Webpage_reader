import { test, expect } from "./fixtures";
import {
  createArticle,
  seedProviderConfig,
  sendExtensionMessage,
  startPlayback,
  waitForPlaybackStatus,
} from "./fixtures";

/** 真实终止 MV3 SW 后，从持久化偏移重建 Offscreen 播放。 */
test("停止 Service Worker 后继续，从原句和偏移恢复", async ({
  context,
  workbench,
  extensionId,
}) => {
  await seedProviderConfig(workbench);
  const { articleId } = await createArticle(
    workbench,
    "这是用于冷启动恢复的第一句较长正文，确保暂停后仍有播放进度。第二句用于确认文章保持完整。",
  );
  await startPlayback(workbench, articleId);
  await waitForPlaybackStatus(workbench, ["playing"]);
  await workbench.waitForTimeout(300);
  await sendExtensionMessage(workbench, "playback/control", { action: "pause" });
  await waitForPlaybackStatus(workbench, ["paused"]);
  const savedOffset = await workbench.evaluate(async () => {
    const result = await chrome.storage.session.get("reader:activePlayback");
    return result["reader:activePlayback"]?.segmentOffsetMs as number | undefined;
  });
  expect(savedOffset).toBeGreaterThan(0);

  const worker = context.serviceWorkers().find((item) => item.url().includes(extensionId));
  if (!worker) throw new Error("找不到扩展 Service Worker");
  const workerCdp = await context.newCDPSession(workbench);
  await workerCdp.send("ServiceWorker.enable");
  // 终止该测试 profile 的 SW，再通过真实扩展消息触发冷启动。
  await workerCdp.send("ServiceWorker.stopAllWorkers");
  await sendExtensionMessage(workbench, "playback/control", { action: "resume" });
  await waitForPlaybackStatus(workbench, ["playing"]);
  await expect
    .poll(async () => {
      return workbench.evaluate(async () => {
        const result = await chrome.storage.session.get("reader:activePlayback");
        return result["reader:activePlayback"]?.segmentOffsetMs ?? 0;
      });
    })
    .toBeGreaterThan(savedOffset!);
});
