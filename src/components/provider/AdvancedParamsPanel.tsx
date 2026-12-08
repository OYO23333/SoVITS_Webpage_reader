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
  const params = preset.inferenceParams;

  function updateInference(patch: Partial<InferenceParams>): void {
    onChange({ inferenceParams: { ...params, ...patch } });
  }

  function reset(): void {
    onChange({
      textLanguage: DEFAULT_TEXT_LANGUAGE,
      promptLanguage: DEFAULT_TEXT_LANGUAGE,
      auxReferencePaths: [],
      inferenceParams: { ...DEFAULT_INFERENCE_PARAMS },
    });
  }

  return (
    <>
      <details className="advanced">
        <summary>参考音频与语言</summary>
        <p className="hint">
          {isFabric
            ? "Fabric 按角色管理参考音频；OpenAI 兼容接口不接收以下字段，仅语速可调整。"
            : "路径须能被 GPT-SoVITS 服务端读取。辅助参考音频每行填写一个路径。"}
        </p>
        <label>
          辅助参考音频路径（每行一个，可选）
          <textarea
            disabled={isFabric}
            rows={3}
            value={(preset.auxReferencePaths ?? []).join("\n")}
            onChange={(event) =>
              onChange({
                auxReferencePaths: event.target.value
                  .split(/\r?\n/)
                  .map((path) => path.trim())
                  .filter(Boolean),
              })
            }
          />
        </label>
        <div className="fields">
          <label>
            正文文本语言
            <select
              disabled={isFabric}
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
            参考文本语言
            <select
              disabled={isFabric}
              value={preset.promptLanguage}
              onChange={(event) => onChange({ promptLanguage: event.target.value as TextLanguage })}
            >
              {TEXT_LANGUAGES.map((language) => (
                <option key={language} value={language}>
                  {LANGUAGE_LABELS[language]}
                </option>
              ))}
            </select>
          </label>
        </div>
      </details>

      <details className="advanced">
        <summary>切分与合成参数</summary>
        <p className="hint">
          {isFabric
            ? "Fabric 的 OpenAI 兼容接口只接受语速；其他字段置灰且不会发送。"
            : "以下参数发送到 api_v2 的 /tts。切分由服务端对每条扩展分句执行。保存后新参数会使旧音频缓存失效。"}
        </p>
        <label>
          语速（0.5–2.0）
          <input
            type="number"
            min="0.5"
            max="2"
            step="0.05"
            value={params.speedFactor ?? 1}
            onChange={(event) => updateInference({ speedFactor: Number(event.target.value) })}
          />
        </label>
        <label>
          切分方式
          <select
            disabled={isFabric}
            value={params.textSplitMethod ?? DEFAULT_INFERENCE_PARAMS.textSplitMethod}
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
              disabled={isFabric}
              type="number"
              min="1"
              max="100"
              step="1"
              value={params.topK ?? DEFAULT_INFERENCE_PARAMS.topK}
              onChange={(event) => updateInference({ topK: Number(event.target.value) })}
            />
          </label>
          <label>
            top_p（0–1）
            <input
              disabled={isFabric}
              type="number"
              min="0"
              max="1"
              step="0.05"
              value={params.topP ?? DEFAULT_INFERENCE_PARAMS.topP}
              onChange={(event) => updateInference({ topP: Number(event.target.value) })}
            />
          </label>
          <label>
            temperature（0–2）
            <input
              disabled={isFabric}
              type="number"
              min="0"
              max="2"
              step="0.05"
              value={params.temperature ?? DEFAULT_INFERENCE_PARAMS.temperature}
              onChange={(event) => updateInference({ temperature: Number(event.target.value) })}
            />
          </label>
        </div>
        <div className="fields">
          <label>
            重复惩罚（1–2）
            <input
              disabled={isFabric}
              type="number"
              min="1"
              max="2"
              step="0.05"
              value={params.repetitionPenalty ?? DEFAULT_INFERENCE_PARAMS.repetitionPenalty}
              onChange={(event) =>
                updateInference({ repetitionPenalty: Number(event.target.value) })
              }
            />
          </label>
          <label>
            采样步数（4–64）
            <input
              disabled={isFabric}
              type="number"
              min="4"
              max="64"
              step="1"
              value={params.sampleSteps ?? DEFAULT_INFERENCE_PARAMS.sampleSteps}
              onChange={(event) => updateInference({ sampleSteps: Number(event.target.value) })}
            />
          </label>
          <label>
            随机种子（-1 为随机）
            <input
              disabled={isFabric}
              type="number"
              min="-1"
              max="2147483647"
              step="1"
              value={params.seed ?? DEFAULT_INFERENCE_PARAMS.seed}
              onChange={(event) => updateInference({ seed: Number(event.target.value) })}
            />
          </label>
        </div>
        <label>
          分段间隔（0–1 秒）
          <input
            disabled={isFabric}
            type="number"
            min="0"
            max="1"
            step="0.05"
            value={params.fragmentInterval ?? DEFAULT_INFERENCE_PARAMS.fragmentInterval}
            onChange={(event) => updateInference({ fragmentInterval: Number(event.target.value) })}
          />
        </label>
        <label className="reader-options__check">
          <input
            disabled={isFabric}
            type="checkbox"
            checked={params.superSampling ?? false}
            onChange={(event) => updateInference({ superSampling: event.target.checked })}
          />
          启用音频超采样
        </label>
        <button type="button" onClick={reset}>
          恢复默认参数
        </button>
      </details>
    </>
  );
}
