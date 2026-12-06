import { useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { FloatingReadingPanel } from "./FloatingReadingPanel";
import { usePlaybackProgress } from "@/stores/use-playback-progress";
import { useCallback, useState } from "react";
import floatingCss from "./floating-panel.css?inline";
import optionsCss from "@/components/provider/options-panel.css?inline";
import readerCss from "@/entrypoints/style.css?inline";
import { sendMessage } from "@/messaging/client";
import { toUserMessage } from "@/utils/error-messages";

let mounted = false;
let currentRoot: Root | undefined;

export function mountReaderOverlay(): void {
  if (mounted) return;
  const host = document.createElement("div");
  host.id = "gpt-sovits-reader-overlay";
  host.setAttribute("data-gpt-sovits-overlay", "true");
  host.style.cssText =
    "all: initial; position: fixed; inset: 0; pointer-events: none; z-index: 2147483644;";
  document.documentElement.append(host);
  const shadow = host.attachShadow({ mode: "closed" });
  const styles = document.createElement("style");
  styles.textContent = `${readerCss}\n${optionsCss}\n${floatingCss}`;
  shadow.append(styles);
  const styleRoot = document.createElement("div");
  styleRoot.style.cssText = "position: fixed; inset: 0; pointer-events: none;";
  shadow.append(styleRoot);
  currentRoot = createRoot(styleRoot);
  currentRoot.render(<ReaderOverlay />);
  mounted = true;
}

export function showReaderOverlay(): void {
  const host = document.getElementById("gpt-sovits-reader-overlay");
  host?.style.setProperty("display", "block");
  if (!mounted) mountReaderOverlay();
  document.dispatchEvent(new CustomEvent("reader:visibility", { detail: true }));
}

export function hideReaderOverlay(): void {
  document.getElementById("gpt-sovits-reader-overlay")?.style.setProperty("display", "none");
}

function ReaderOverlay() {
  // 播放快照由 FloatingReadingPanel 内的唯一订阅写入 store，这里只读取，
  // 避免浮层在同一页面注册两个 reader:playback-changed 监听器。
  const progress = usePlayerStore((state) => state.progress);
  return (
    <FloatingReadingPanel
      {...(progress.articleTitle ? { articleTitle: progress.articleTitle } : {})}
      onOpenWorkbench={() => {
        void sendMessage("workbench/open", {
          ...(progress.articleId ? { articleId: progress.articleId } : {}),
          ...(progress.tabId !== undefined ? { tabId: progress.tabId } : {}),
        }).catch((error: unknown) => console.error("[Reader] 打开工作台失败", error));
      }}
    />
  );
}
