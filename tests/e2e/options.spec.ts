import { test, expect } from "./fixtures";
import {
  createArticle,
  seedProviderConfig,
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
    await options.goto(`chrome-extension://${extensionId}/options.html`);
    await expect(options.getByRole("heading", { name: "GPT-SoVITS 设置" })).toBeVisible();
    await expect(options.getByLabel("服务地址")).toHaveValue(/127\.0\.0\.1:19881\/v1$/);
    await expect(options.getByLabel("声音预设名称")).toHaveValue("E2E Voice");
  });

  test("修改服务地址会清空已读取的角色", async ({ workbench, extensionId, context }) => {
    await seedProviderConfig(workbench);
    const options = await context.newPage();
    await options.goto(`chrome-extension://${extensionId}/options.html`);

    const address = options.getByLabel("服务地址");
    await address.fill("http://127.0.0.1:19999/v1");
    // changeBaseUrl 会清空 voiceId；这里只验证界面不再显示旧角色。
    await expect(options.getByLabel("角色")).not.toHaveValue("e2e-voice");
  });

  test("清空音频缓存后用量归零", async ({ workbench, extensionId, context }) => {
    await seedProviderConfig(workbench);
    const { articleId } = await createArticle(
      workbench,
      "缓存测试需要至少一句话，用来触发合成与写入。",
    );
    await startPlayback(workbench, articleId, 0);
    await waitForPlaybackStatus(workbench, ["playing"]);

    const options = await context.newPage();
    await options.goto(`chrome-extension://${extensionId}/options.html`);
    // 等页面读完 cache/usage。
    await expect(options.getByText(/音频缓存 .* \/ .*/)).toBeVisible();
    await options.getByRole("button", { name: "清空音频缓存" }).click();
    await expect(options.getByRole("status")).toContainText("音频缓存已清空。");
    await expect(options.getByText(/音频缓存 0\.0 KB/)).toBeVisible();
  });

  test("历史记录上限更新后回写 storage", async ({ workbench, extensionId, context }) => {
    await seedProviderConfig(workbench);
    const options = await context.newPage();
    await options.goto(`chrome-extension://${extensionId}/options.html`);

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
});
