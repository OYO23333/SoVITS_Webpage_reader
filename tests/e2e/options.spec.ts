import { test, expect } from "./fixtures";
import {
  createArticle,
  MOCK_TTS_BASE_URL,
  seedProviderConfig,
  sendExtensionMessage,
  startPlayback,
  waitForPlaybackStatus,
} from "./fixtures";

/**
 * 设置页的既有行为回归。
 * 不做权限弹窗自动化（Chrome 的权限气泡不在页面 DOM 里），
 * 只覆盖不依赖弹窗的路径：配置编辑、缓存统计、历史上限。
 * 完整权限允许/拒绝流程按 docs/development.md 的人工清单验收。
 */
test.describe("设置页", () => {
  test("已保存的 mock 配置在设置页回显", async ({ workbench, extensionId, context }) => {
    await seedProviderConfig(workbench);

    const options = await context.newPage();
    await options.goto(`chrome-extension://${extensionId}/workbench.html?tab=settings`);
    await expect(options.getByRole("heading", { name: "让文章听起来像你想要的" })).toBeVisible();
    await expect(options.getByLabel("服务地址")).toHaveValue(MOCK_TTS_BASE_URL);
    await expect(options.getByLabel("声音预设名称")).toHaveValue("E2E Voice");
  });

  test("修改服务地址会清空已读取的角色", async ({ workbench, extensionId, context }) => {
    await seedProviderConfig(workbench);
    const options = await context.newPage();
    await options.goto(`chrome-extension://${extensionId}/workbench.html?tab=settings`);

    const address = options.getByLabel("服务地址");
    await address.fill("http://127.0.0.1:19999/v1");
    // changeBaseUrl 会清空 voiceId；这里只验证界面不再显示旧角色。
    await expect(options.getByLabel("角色")).not.toHaveValue("e2e-voice");
    await options.getByRole("button", { name: "保存配置" }).click();
    await expect(options.getByRole("status")).toContainText(
      "请先点击“读取角色”，选择一个 Fabric 角色",
    );
    await options.getByRole("button", { name: "试听" }).click();
    await expect(options.getByRole("status")).toContainText(
      "请先点击“读取角色”，选择一个 Fabric 角色",
    );
  });

  test("清空音频缓存后用量归零", async ({ workbench, extensionId, context }) => {
    await seedProviderConfig(workbench);
    const { articleId } = await createArticle(
      workbench,
      "缓存测试需要至少一句话，用来触发合成与写入。",
    );
    await startPlayback(workbench, articleId, 0);
    await waitForPlaybackStatus(workbench, ["playing"]);
    // 先停止，避免在途合成在清空后又写回缓存，导致用量断言抖动。
    await workbench.getByTestId("player-stop").click();
    await waitForPlaybackStatus(workbench, ["stopped", "ready", "idle"]);

    const options = await context.newPage();
    await options.goto(`chrome-extension://${extensionId}/workbench.html?tab=settings`);
    // 等页面读完 cache/usage。
    await expect(options.getByText(/音频缓存 .* \/ .*/)).toBeVisible();
    await options.getByRole("button", { name: "清空音频缓存" }).click();
    await expect(options.getByRole("status")).toContainText("音频缓存已清空。");
    // 小于 1 KB 时 formatBytes 显示字节数（0 B），不再固定显示 0.0 KB。
    await expect(options.getByText(/音频缓存 0 B/)).toBeVisible();
  });

  test("历史记录上限更新后回写 storage", async ({ workbench, extensionId, context }) => {
    await seedProviderConfig(workbench);
    const options = await context.newPage();
    await options.goto(`chrome-extension://${extensionId}/workbench.html?tab=settings`);

    const input = options.getByLabel("历史记录条数（0–50）");
    await input.fill("5");
    await input.blur();
    await expect(options.getByRole("status")).toContainText("历史记录保留 5 条。");

    const stored = await options.evaluate(async () => {
      const result = await chrome.storage.local.get("settings");
      return (result.settings as { historyLimit?: number } | undefined)?.historyLimit;
    });
    expect(stored).toBe(5);
  });

  test("非法服务地址被拒绝且原配置保持有效", async ({ workbench, extensionId, context }) => {
    await seedProviderConfig(workbench);
    const options = await context.newPage();
    await options.goto(`chrome-extension://${extensionId}/workbench.html?tab=settings`);
    for (const url of ["http://user:password@127.0.0.1:19881/v1", "ftp://example.com/v1"]) {
      await options.getByLabel("服务地址").fill(url);
      await options.getByRole("button", { name: "保存配置" }).click();
      await expect(options.getByRole("status")).toContainText("服务地址");
      const state = await options.evaluate(async () => {
        return chrome.storage.local.get("settings");
      });
      expect(state.settings.activeProviderId).toBe("e2e-provider");
      expect(state.settings.activeVoicePresetId).toBe("e2e-preset");
    }
  });

  test("历史关闭再开启只恢复最近文章，已删除句子不复活", async ({ workbench }) => {
    await seedProviderConfig(workbench);
    const { articleId } = await createArticle(workbench, "历史关闭再开启后仍可从正文重新合成。");
    await startPlayback(workbench, articleId);
    await waitForPlaybackStatus(workbench, ["playing"]);
    await sendExtensionMessage(workbench, "playback/control", { action: "stop" });
    await workbench.getByRole("button", { name: "朗读历史" }).click();
    await expect(workbench.getByText("E2E 测试文章").first()).toBeVisible();
    await workbench.getByRole("button", { name: "声音设置" }).click();
    const limit = workbench.getByLabel("历史记录条数（0–50）");
    await limit.fill("0");
    await limit.blur();
    await expect(workbench.getByRole("status")).toContainText("历史记录已关闭");
    await workbench.getByRole("button", { name: "朗读历史" }).click();
    await expect(workbench.getByText("历史记录已关闭。")).toBeVisible();
    await workbench.getByRole("button", { name: "声音设置" }).click();
    await limit.fill("5");
    await limit.blur();
    await expect(workbench.getByRole("status")).toContainText("历史记录保留 5 条");
    await workbench.getByRole("button", { name: "朗读历史" }).click();
    await expect(workbench.getByText("E2E 测试文章").first()).toBeVisible();
    await expect(workbench.getByText("有音频")).toHaveCount(0);
    await startPlayback(workbench, articleId);
    await waitForPlaybackStatus(workbench, ["playing"]);
  });
});
