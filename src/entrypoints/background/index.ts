import { registerMessageHandler } from "@/messaging/handlers/register";
import { createArticle } from "@/services/article-service";
import {
  loadConfiguration,
  saveConfiguration,
  getSettings,
  listConfigurationVoices,
  updateSettings,
} from "@/services/settings-service";
import { parseBaseUrl } from "@/services/permission-service";
import { testVoice } from "@/services/voice-test-service";
import { getArticle, getSegments, listArticles } from "@/storage/repositories/article-repository";
import { recoverInterruptedJobs } from "@/storage/repositories/progress-repository";
import { playbackController } from "@/core/playback/playback-controller";
import { clearAudioCache, getCacheUsage } from "@/core/cache/audio-cache";
import {
  clearSegmentHistory,
  listArticleHistory,
  listSegmentHistory,
} from "@/storage/repositories/history-repository";
import { logger } from "@/utils/logger";

export default defineBackground(() => {
  void recoverInterruptedJobs().catch((error) => logger.error("恢复任务状态失败", error));

  registerMessageHandler({
    "article/create": (input) => createArticle(input),
    "article/list": () => listArticles(),
    "workbench/open": async ({ articleId, tabId }) => {
      const params = new URLSearchParams();
      if (articleId) params.set("articleId", articleId);
      if (tabId !== undefined) params.set("tabId", String(tabId));
      const query = params.toString();
      const url = chrome.runtime.getURL(`workbench.html${query ? `?${query}` : ""}`);
      // 生产 manifest 没有 tabs 权限，不能按 URL 查询；直接新开工作台更可靠。
      await chrome.tabs.create({ url });
    },
    "options/open": () => chrome.runtime.openOptionsPage(),
    "article/last": async () => {
      // 优先最近编辑/保存的文章，避免 lastPlayback 把刚保存但未播放的文章遮住。
      const latest = (await listArticles()).slice(0, 1);
      if (latest.length) return latest;
      const result = await chrome.storage.local.get("lastPlayback");
      const articleId = (result.lastPlayback as { articleId?: string } | undefined)?.articleId;
      const article = articleId ? await getArticle(articleId) : undefined;
      return article ? [article] : [];
    },
    "article/get": async ({ articleId }) => {
      const article = await getArticle(articleId);
      if (!article) throw new Error("文章不存在");
      return { article, segments: await getSegments(articleId) };
    },
    "playback/start": async ({ articleId, startOrdinal, tabId }) => {
      const state = await playbackController.start(articleId, startOrdinal ?? 0, tabId);
      // 新 start 会取消仍在等待 Offscreen 初始化的旧启动；返回现有快照即可。
      return {
        sessionId: state.sessionId ?? "",
        articleId: state.articleId ?? articleId,
        currentOrdinal: state.currentOrdinal,
        status: state.status,
        updatedAt: Date.now(),
      };
    },
    "playback/control": ({ action, ordinal }) => playbackController.control(action, ordinal),
    "playback/get": async () => {
      await playbackController.ensureRestored();
      return playbackController.snapshot;
    },
    "config/save": ({ provider, preset }) =>
      saveConfiguration({ ...provider, baseUrl: parseBaseUrl(provider.baseUrl) }, preset),
    "config/get": () => loadConfiguration(),
    "config/test": ({ provider, preset }) => testVoice(provider, preset),
    "config/voices": ({ provider }) =>
      listConfigurationVoices({ ...provider, baseUrl: parseBaseUrl(provider.baseUrl) }),
    "cache/clear": () => clearAudioCache(),
    "cache/usage": async () => ({
      bytes: await getCacheUsage(),
      limitBytes: (await getSettings()).cacheLimitBytes,
    }),
    "settings/get": () => getSettings(),
    "settings/update": (patch) => updateSettings(patch),
    "history/articles": ({ limit }) => listArticleHistory(limit),
    "history/segments": ({ limit }) => listSegmentHistory(limit),
    "history/segments/clear": () => clearSegmentHistory(),
    "offscreen/event": (payload) => playbackController.handleOffscreenEvent(payload),
    // offscreen/play、offscreen/control、offscreen/voice-test 只由 Offscreen 监听。
  });

  chrome.commands.onCommand.addListener((command) => {
    void (async () => {
      await playbackController.ensureRestored();
      if (command === "toggle-playback") {
        const status = playbackController.snapshot.status;
        const action = status === "playing" || status === "loading" ? "pause" : "resume";
        await playbackController.control(action);
      }
      if (command === "stop-playback") await playbackController.control("stop");
    })().catch((error) => logger.error("快捷键播放控制失败", error));
  });
});
