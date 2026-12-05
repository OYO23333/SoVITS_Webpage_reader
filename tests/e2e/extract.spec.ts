import { test, expect } from "./fixtures";
import { seedProviderConfig } from "./fixtures";

/**
 * 网页正文提取。
 *
 * 生产入口是 Popup 的「提取并朗读」按钮：extractActiveTab() 用
 * chrome.scripting.executeScript 注入 reader.js，再用 chrome.tabs.sendMessage 取正文。
 * 这里用同样的后台消息路径，只是不点击真实 action 图标。
 */
test.describe("网页正文提取", () => {
  test("在真实 http 页面上提取正文并保存", async ({ workbench, context }) => {
    await seedProviderConfig(workbench);

    // 起一个简单的测试网页，内容固定，便于断言。
    const page = await context.newPage();
    await page.route("http://127.0.0.1:19881/test-article", (route) =>
      route.fulfill({
        status: 200,
        contentType: "text/html; charset=utf-8",
        body: `<!doctype html><html lang="zh-CN"><head><title>提取测试文章</title></head><body>
          <article>
            <h1>提取测试文章</h1>
            <p>第一段足够长，用来让 Readability 判定这是正文区域，而不是导航或广告。</p>
            <p>第二段继续补充内容，确保清洗后的文本包含完整的句子边界。</p>
            <p>第三段给出结论，整段文章应该在提取后保留这些段落顺序。</p>
          </article>
        </body></html>`,
      }),
    );
    await page.goto("http://127.0.0.1:19881/test-article");
    await expect(page.getByRole("heading", { name: "提取测试文章" })).toBeVisible();

    // 在扩展页面里调用与 Popup 相同的后台路径，只是用 chrome.scripting 直接注入。
    const result = await workbench.evaluate(
      async ({ tabUrl }) => {
        const [tab] = await chrome.tabs.query({ url: tabUrl });
        if (!tab?.id) return { ok: false, error: "找不到测试标签页" };
        try {
          await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["reader.js"] });
          const response = await chrome.tabs.sendMessage(tab.id, { type: "reader:extract" });
          return response as {
            ok: boolean;
            data?: { title: string; text: string; sourceType: string };
            error?: string;
          };
        } catch (error) {
          return { ok: false, error: String(error) };
        }
      },
      { tabUrl: "http://127.0.0.1:19881/test-article" },
    );

    expect(result.ok, result.error).toBeTruthy();
    expect(result.data?.text).toContain("第一段足够长");
    expect(result.data?.text).toContain("第三段给出结论");
    expect(result.data?.title).toBe("提取测试文章");
  });

  test("注入后浮层不遮挡网页点击", async ({ workbench, context }) => {
    await seedProviderConfig(workbench);
    const page = await context.newPage();
    await page.route("http://127.0.0.1:19881/overlay-test", (route) =>
      route.fulfill({
        status: 200,
        contentType: "text/html; charset=utf-8",
        body: `<!doctype html><html lang="zh-CN"><body>
          <article><h1>浮层点击测试</h1><p>正文段落用于确认内容脚本可以注入。</p></article>
          <button id="under-overlay" onclick="this.textContent='已点击'">页面按钮</button>
        </body></html>`,
      }),
    );
    await page.goto("http://127.0.0.1:19881/overlay-test");
    await workbench.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ url: "http://127.0.0.1:19881/overlay-test" });
      if (!tab?.id) throw new Error("找不到标签页");
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["reader.js"] });
    });
    await expect(page.locator("#gpt-sovits-reader-overlay")).toHaveCount(1);
    await page.getByRole("button", { name: "页面按钮" }).click();
    await expect(page.getByRole("button", { name: "已点击" })).toBeVisible();
  });

  test("选区优先于全文提取", async ({ workbench, context }) => {
    await seedProviderConfig(workbench);

    const page = await context.newPage();
    await page.route("http://127.0.0.1:19881/selection-test", (route) =>
      route.fulfill({
        status: 200,
        contentType: "text/html; charset=utf-8",
        body: `<!doctype html><html lang="zh-CN"><body>
          <p id="only-this">只提取这句话，不提取其它段落。</p>
          <p>这句不应该出现在选区提取结果里。</p>
        </body></html>`,
      }),
    );
    await page.goto("http://127.0.0.1:19881/selection-test");
    await page.evaluate(() => {
      const element = document.getElementById("only-this");
      if (!element) return;
      const range = document.createRange();
      range.selectNodeContents(element);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    });

    const result = await workbench.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ url: "http://127.0.0.1:19881/selection-test" });
      if (!tab?.id) return { ok: false, error: "找不到标签页" };
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["reader.js"] });
      const response = await chrome.tabs.sendMessage(tab.id, { type: "reader:extract" });
      return response as {
        ok: boolean;
        data?: { text: string; sourceType: string };
        error?: string;
      };
    });

    expect(result.ok, result.error).toBeTruthy();
    expect(result.data?.sourceType).toBe("selection");
    expect(result.data?.text).toContain("只提取这句话");
    expect(result.data?.text).not.toContain("不应该出现在");
  });
});
