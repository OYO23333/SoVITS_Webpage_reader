import type { InferenceParams, VoicePreset } from "@/types/provider";
import {
  DEFAULT_INFERENCE_PARAMS,
  DEFAULT_TEXT_LANGUAGE,
  TEXT_LANGUAGES,
  TEXT_SPLIT_METHODS,
  type TextLanguage,
} from "@/core/settings/inference-params";

const LANGUAGE_LABELS: Record<TextLanguage, string> = {
  auto: "自动检测",
  zh: "中文",
  ja: "日语",
  en: "英语",
  ko: "韩语",
  yue: "粤语",
};

const SPLIT_LABELS: Record<(typeof TEXT_SPLIT_METHODS)[number], string> = {
  cut0: "不切分",
  cut1: "按标点",
  cut2: "按标点+逗号",
  cut3: "按标点+空格",
  cut4: "按标点+换行",
  cut5: "按标点+逗号（默认）",
};

interface Props {
  preset: VoicePreset;
  isFabric: boolean;
  onChange: (patch: Partial<VoicePreset>) => void;
}

export function AdvancedParamsPanel({ preset, isFabric, onChange }: Props) {
  function updateInference(patch: Partial<InferenceParams>): void {
    onChange({ inferenceParams: { ...preset.inferenceParams, ...patch } });
  }

  function reset(): void {
    onChange({
      textLanguage: DEFAULT_TEXT_LANGUAGE,
      promptLanguage: DEFAULT_TEXT_LANGUAGE,
      inferenceParams: { ...DEFAULT_INFERENCE_PARAMS },
    });
  }

  return (
    <details className="advanced">
      <summary>高级合成参数</summary>
      <p className="hint">
        {isFabric
          ? "Fabric 的 OpenAI 兼容接口只接受语速；文本语言、切分与采样参数不会发送。"
          : "这些参数只对 api_v2 的 /tts 请求生效，保存后新参数会使旧音频缓存失效。"}
      </p>
      <label>
        语速（0.5–2.0）
        <input
          type="number"
          min="0.5"
          max="2"
          step="0.05"
          value={preset.inferenceParams.speedFactor ?? 1}
          onChange={(event) => updateInference({ speedFactor: Number(event.target.value) })}
        />
      </label>
      {!isFabric && (
        <>
          <div className="fields">
            <label>
              正文语言
              <select
                value={preset.textLanguage}
                onChange={(event) => onChange({ textLanguage: event.target.value as TextLanguage })}
              >
                {TEXT_LANGUAGES.map((language) => (
                  <option key={language} value={language}>
                    {LANGUAGE_LABELS[language]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              参考语言
              <select
                value={preset.promptLanguage}
                onChange={(event) =>
                  onChange({ promptLanguage: event.target.value as TextLanguage })
                }
              >
                {TEXT_LANGUAGES.map((language) => (
                  <option key={language} value={language}>
                    {LANGUAGE_LABELS[language]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            切分方式
            <select
              value={
                preset.inferenceParams.textSplitMethod ?? DEFAULT_INFERENCE_PARAMS.textSplitMethod
              }
              onChange={(event) => updateInference({ textSplitMethod: event.target.value })}
            >
              {TEXT_SPLIT_METHODS.map((method) => (
                <option key={method} value={method}>
                  {SPLIT_LABELS[method]}
                </option>
              ))}
            </select>
          </label>
          <div className="fields">
            <label>
              top_k（1–100）
              <input
                type="number"
                min="1"
                max="100"
                step="1"
                value={preset.inferenceParams.topK ?? DEFAULT_INFERENCE_PARAMS.topK}
                onChange={(event) => updateInference({ topK: Number(event.target.value) })}
              />
            </label>
            <label>
              top_p（0–1）
              <input
                type="number"
                min="0"
                max="1"
                step="0.05"
                value={preset.inferenceParams.topP ?? DEFAULT_INFERENCE_PARAMS.topP}
                onChange={(event) => updateInference({ topP: Number(event.target.value) })}
              />
            </label>
            <label>
              temperature（0–2）
              <input
                type="number"
                min="0"
                max="2"
                step="0.05"
                value={preset.inferenceParams.temperature ?? DEFAULT_INFERENCE_PARAMS.temperature}
                onChange={(event) => updateInference({ temperature: Number(event.target.value) })}
              />
            </label>
          </div>
        </>
      )}
      <button type="button" onClick={reset}>
        恢复默认参数
      </button>
    </details>
  );
}
