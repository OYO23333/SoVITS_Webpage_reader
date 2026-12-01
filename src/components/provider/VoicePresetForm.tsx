import type { VoicePreset } from "@/types/provider";

export function VoicePresetForm({
  preset,
  onChange,
}: {
  preset: VoicePreset;
  onChange: (preset: VoicePreset) => void;
}) {
  return (
    <label>
      参考音频路径
      <input
        value={preset.promptAudioPath}
        onChange={(event) => onChange({ ...preset, promptAudioPath: event.target.value })}
      />
    </label>
  );
}
