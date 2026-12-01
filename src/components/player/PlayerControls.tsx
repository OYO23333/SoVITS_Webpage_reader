import { sendMessage } from "@/messaging/client";

export function PlayerControls({
  status,
  disabled = false,
}: {
  status: string;
  disabled?: boolean;
}) {
  const control = (action: "pause" | "resume" | "stop" | "next" | "previous") =>
    void sendMessage("playback/control", { action });
  return (
    <div className="controls">
      <button disabled={disabled} onClick={() => control("previous")} title="上一句">
        ←
      </button>
      <button
        disabled={disabled}
        onClick={() => control(status === "playing" ? "pause" : "resume")}
      >
        {status === "playing" ? "暂停" : "继续"}
      </button>
      <button disabled={disabled} onClick={() => control("stop")}>
        停止
      </button>
      <button disabled={disabled} onClick={() => control("next")} title="下一句">
        →
      </button>
    </div>
  );
}
