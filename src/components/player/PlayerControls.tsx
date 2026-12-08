import { useState } from "react";
import { sendMessage } from "@/messaging/client";
import { toUserMessage } from "@/utils/error-messages";

export function PlayerControls({
  status,
  disabled = false,
}: {
  status: string;
  disabled?: boolean;
}) {
  const [error, setError] = useState("");
  // loading 期间合成仍在进行，按钮必须显示“暂停”并发送 pause；
  // 之前这里只认 playing，点击会发送 resume，而控制器对 loading 的 resume 直接忽略。
  const pausable = status === "playing" || status === "loading";
  const control = (action: "pause" | "resume" | "stop" | "next" | "previous") => {
    setError("");
    void sendMessage("playback/control", { action }).catch((cause) =>
      setError(toUserMessage(cause)),
    );
  };
  return (
    <div className="controls">
      <button
        data-testid="player-previous"
        disabled={disabled}
        onClick={() => control("previous")}
        title="上一句"
      >
        ←
      </button>
      <button
        data-testid="player-toggle"
        disabled={disabled}
        onClick={() => control(pausable ? "pause" : "resume")}
      >
        {pausable ? "暂停" : "继续"}
      </button>
      <button
        data-testid="player-stop"
        disabled={disabled}
        onClick={() => control("stop")}
        title="终止朗读并停止后文合成"
      >
        终止
      </button>
      <button
        data-testid="player-next"
        disabled={disabled}
        onClick={() => control("next")}
        title="下一句"
      >
        →
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
