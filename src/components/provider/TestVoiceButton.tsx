import type { HealthResult } from "@/types/provider";

export function TestVoiceButton({
  testing,
  result,
  onClick,
}: {
  testing: boolean;
  result?: HealthResult;
  onClick: () => void;
}) {
  return (
    <button type="button" disabled={testing} onClick={onClick}>
      {testing ? "测试中…" : result?.ok ? "重新试听" : "连接测试"}
    </button>
  );
}
