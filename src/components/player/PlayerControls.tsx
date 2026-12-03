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
        onClick={() => control(status === "playing" ? "pause" : "resume")}
      >
        {status === "playing" ? "暂停" : "继续"}
      </button>
      <button data-testid="player-stop" disabled={disabled} onClick={() => control("stop")}>
        停止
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
