import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { usePlayerStore } from "@/stores/player-store";
import { sendMessage } from "@/messaging/client";
import { STATUS_LABELS } from "@/components/player/PlaybackStatus";
import { toUserMessage } from "@/utils/error-messages";
import type { PlaybackProgress } from "@/types/playback";
import OptionsPanel from "@/components/provider/OptionsPanel";
import { ArrowIcon, CloseIcon, PlayIcon, ReadIcon, StopIcon } from "./icons";
import "./floating-panel.css";

export type FloatingPanelTab = "player" | "settings";

function formatTime(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function FloatingReadingPanel({
  articleTitle,
  onOpenWorkbench,
}: {
  articleTitle?: string;
  onOpenWorkbench?: () => void;
}) {
  const [tab, setTab] = useState<FloatingPanelTab>("player");
  const [open, setOpen] = useState(false);
  const [visible, setVisible] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const onVisibility = (event: Event) => {
      const detail = (event as CustomEvent<boolean>).detail;
      if (typeof detail === "boolean") setVisible(detail);
    };
    document.addEventListener("reader:visibility", onVisibility);
    return () => document.removeEventListener("reader:visibility", onVisibility);
  }, []);
  const [position, setPosition] = useState<{ x: number | null; y: number | null }>({
    x: null,
    y: null,
  });
  const rootRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const draggedRef = useRef(false);
  const { progress, setProgress } = usePlayerStore();

  useEffect(() => {
    void sendMessage("playback/get", undefined)
      .then(setProgress)
      .catch((cause) => setError(toUserMessage(cause)));
    const listener = (message: { type?: string; payload?: PlaybackProgress }) => {
      if (message.type === "reader:playback-changed" && message.payload)
        setProgress(message.payload);
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, [setProgress]);

  const control = useCallback((action: "pause" | "resume" | "stop" | "previous" | "next") => {
    setError("");
    void sendMessage("playback/control", { action }).catch((cause) =>
      setError(toUserMessage(cause)),
    );
  }, []);

  function startDrag(event: PointerEvent<HTMLButtonElement>): void {
    const rect = rootRef.current?.getBoundingClientRect();
    // 只响应主键/触摸；部分环境不提供 button（undefined），不能因此拒绝拖动。
    if (!rect || event.button > 0) return;
    drag.current = {
      id: event.pointerId,
      x: rect.left,
      y: rect.top,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event: PointerEvent<HTMLButtonElement>): void {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    const deltaX = event.clientX - current.startX;
    const deltaY = event.clientY - current.startY;
    if (Math.abs(deltaX) + Math.abs(deltaY) > 4) {
      current.moved = true;
      draggedRef.current = true;
    }
    if (!current.moved) return;
    setPosition({
      x: Math.max(10, Math.min(window.innerWidth - 66, current.x + deltaX)),
      y: Math.max(10, Math.min(window.innerHeight - 66, current.y + deltaY)),
    });
  }

  function endDrag(): void {
    drag.current = null;
  }

  function togglePanel(): void {
    // 浏览器在 pointerup 后才触发 click，此时 drag.current 已清空；
    // 只消费本次拖拽产生的 click，不能把标志永久留到下一次点击。
    if (draggedRef.current) {
      draggedRef.current = false;
      return;
    }
    setOpen((value) => !value);
  }

  if (!visible) return null;

  return (
    <div
      ref={rootRef}
      className={`reader-floating ${open ? "reader-floating--open" : ""} ${position.x !== null ? "reader-floating--moved" : ""}`}
      style={position.x !== null ? { left: `${position.x}px`, top: `${position.y}px` } : undefined}
      data-gpt-sovits-overlay="true"
    >
      <button
        className="reader-floating__icon"
        type="button"
        aria-label="打开阅读器"
        aria-expanded={open}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onClick={togglePanel}
      >
        <ReadIcon />
        <span
          className="reader-floating__status-dot"
          data-playing={progress.status === "playing"}
        />
      </button>
      {open && (
        <section className="reader-floating__panel" aria-label="阅读器面板">
          <header className="reader-floating__header">
            <div className="reader-floating__brand">
              <span className="reader-floating__brand-icon">
                <ReadIcon />
              </span>
              <strong>阅读器</strong>
            </div>
            <div className="reader-floating__tabs" role="tablist" aria-label="阅读器视图">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "player"}
                className={tab === "player" ? "active" : ""}
                onClick={() => setTab("player")}
              >
                朗读
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "settings"}
                className={tab === "settings" ? "active" : ""}
                onClick={() => setTab("settings")}
              >
                声音
              </button>
            </div>
            <button
              className="reader-floating__close"
              type="button"
              title="关闭面板"
              aria-label="关闭面板"
              onClick={() => setOpen(false)}
            >
              <CloseIcon />
            </button>
          </header>
          <div className="reader-floating__body">
            {tab === "settings" ? (
              <OptionsPanel embedded />
            ) : (
              <div className="reader-floating__player">
                <div className="reader-floating__eyebrow">正在阅读</div>
                <h2>{articleTitle ?? "当前网页"}</h2>
                <p className="reader-floating__status">
                  {STATUS_LABELS[progress.status] ?? progress.status}
                </p>
                <div className="reader-floating__sentence">
                  {progress.currentText ??
                    (progress.totalSegments > 0
                      ? `第 ${progress.currentOrdinal + 1} / ${progress.totalSegments} 句`
                      : "还没有开始朗读")}
                </div>
                <div className="reader-floating__time">{formatTime(progress.segmentOffsetMs)}</div>
                <div className="reader-floating__controls">
                  <button
                    type="button"
                    title="上一句"
                    aria-label="上一句"
                    disabled={!progress.articleId}
                    onClick={() => control("previous")}
                  >
                    <ArrowIcon direction="previous" />
                  </button>
                  <button
                    className="reader-floating__play"
                    type="button"
                    aria-label={progress.status === "playing" ? "暂停" : "继续"}
                    disabled={!progress.articleId}
                    onClick={() => control(progress.status === "playing" ? "pause" : "resume")}
                  >
                    <PlayIcon playing={progress.status === "playing"} />
                  </button>
                  <button
                    type="button"
                    title="下一句"
                    aria-label="下一句"
                    disabled={!progress.articleId}
                    onClick={() => control("next")}
                  >
                    <ArrowIcon direction="next" />
                  </button>
                  <button
                    className="reader-floating__stop"
                    type="button"
                    title="停止"
                    aria-label="停止"
                    disabled={!progress.articleId}
                    onClick={() => control("stop")}
                  >
                    <StopIcon />
                  </button>
                </div>
                {onOpenWorkbench && (
                  <button
                    className="reader-floating__workbench"
                    type="button"
                    onClick={onOpenWorkbench}
                  >
                    打开阅读工作台
                  </button>
                )}
                {(error || progress.error) && (
                  <p className="reader-floating__error" role="alert">
                    {error || progress.error}
                  </p>
                )}
              </div>
            )}
          </div>
          <footer className="reader-floating__footer">
            <span>本地语音 · GPT-SoVITS</span>
            <button
              type="button"
              onClick={() => {
                setVisible(false);
                document
                  .getElementById("gpt-sovits-reader-overlay")
                  ?.style.setProperty("display", "none");
              }}
            >
              隐藏
            </button>
          </footer>
        </section>
      )}
    </div>
  );
}
