import { useEffect, useRef, useState, type FormEvent } from "react";
import { sendMessage } from "@/messaging/client";
import { VOICE_TEST_ERROR } from "@/messaging/events";
import { parseBaseUrl } from "@/services/permission-service";
import { AdvancedParamsPanel } from "@/components/provider/AdvancedParamsPanel";
import { clampHistoryLimit } from "@/core/history/history-policy";
import { normalizePresetForSave } from "@/core/settings/inference-params";
import { nextPresetRevision } from "@/core/settings/preset-revision";
import { toUserMessage } from "@/utils/error-messages";
import { formatBytes } from "@/utils/format";
import { DEFAULT_PRESET, DEFAULT_PROVIDER, DEFAULT_SETTINGS } from "@/types/settings";
import type { ApiProfile, ProviderConfig, VoiceInfo, VoicePreset } from "@/types/provider";
import "./options-panel.css";

const PROFILE_LABELS: Record<ApiProfile, string> = {
  "gpt-sovits-fabric-v1": "GPT-SoVITS Fabric（OpenAI 兼容，推荐）",
  "gpt-sovits-api-v2": "GPT-SoVITS api_v2（POST /tts，实验性）",
};

/** 未在真实部署上验证的 Profile 必须显式提示，不能只靠选项文字。 */
const EXPERIMENTAL_PROFILE_HINT =
  "api_v2 尚未在真实 GPT-SoVITS 部署上完成 WAV 真机验证，不同版本的服务端可能返回错误或非 WAV 音频。正式支持的是 Fabric OpenAI 兼容接口。";

const PROFILE_DEFAULT_URL: Record<ApiProfile, string> = {
  "gpt-sovits-fabric-v1": "http://127.0.0.1:9881/v1",
  "gpt-sovits-api-v2": "http://127.0.0.1:9880",
};

export default function OptionsPanel({ embedded = false }: { embedded?: boolean } = {}) {
  const [provider, setProvider] = useState<ProviderConfig>({ ...DEFAULT_PROVIDER });
  const [preset, setPreset] = useState<VoicePreset>({ ...DEFAULT_PRESET });
  /** 已持久化的预设；保存时用它判断合成字段是否真的变化。 */
  const [savedPreset, setSavedPreset] = useState<VoicePreset | undefined>(undefined);
  const [voices, setVoices] = useState<VoiceInfo[]>([]);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [voicesLoadedBaseUrl, setVoicesLoadedBaseUrl] = useState("");
  const [message, setMessage] = useState("");
  const [testing, setTesting] = useState(false);
  const [cacheUsage, setCacheUsage] = useState({
    bytes: 0,
    limitBytes: DEFAULT_SETTINGS.cacheLimitBytes,
  });
  const [cacheBusy, setCacheBusy] = useState(false);
  const [historyLimit, setHistoryLimit] = useState(DEFAULT_SETTINGS.historyLimit);
  // 初始 settings/get 可能晚于用户输入返回，不能把已编辑的值覆盖回旧设置。
  const historyLimitDirty = useRef(false);
  const isFabric = provider.apiProfile === "gpt-sovits-fabric-v1";

  useEffect(() => {
    const listener = (message: { type?: string; payload?: { error?: string } }) => {
      if (message.type === VOICE_TEST_ERROR) {
        setMessage(`试听失败：${message.payload?.error ?? "音频无法播放，请清空缓存后重试。"}`);
      }
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, []);

  useEffect(() => {
    void (async () => {
      const config = await sendMessage("config/get", undefined).catch(() => undefined);
      if (config) {
        const isLegacyDemo =
          config.provider.apiProfile === "gpt-sovits-api-v2" &&
          config.provider.baseUrl.replace(/\/$/, "") === "http://127.0.0.1:9880" &&
          !config.preset.voiceId &&
          !config.preset.promptAudioPath?.trim() &&
          config.preset.revision === 1;
        const activeProvider: ProviderConfig = isLegacyDemo
          ? {
              ...config.provider,
              name: "本机 GPT-SoVITS Fabric",
              apiProfile: "gpt-sovits-fabric-v1",
              baseUrl: PROFILE_DEFAULT_URL["gpt-sovits-fabric-v1"],
            }
          : config.provider;
        setProvider(activeProvider);
        setPreset(isLegacyDemo ? { ...config.preset, voiceId: "", voiceName: "" } : config.preset);
        setSavedPreset(config.preset);
        setVoicesLoadedBaseUrl(isLegacyDemo ? "" : config.provider.baseUrl);
        if (isLegacyDemo) setMessage("旧的示例地址尚未配置，请读取角色并保存。");
        if (activeProvider.apiProfile === "gpt-sovits-fabric-v1") {
          const origin = tryOrigin(activeProvider.baseUrl);
          // 内容脚本里没有 chrome.permissions；浮层只读展示，授权与保存回设置页。
          const granted =
            embedded || !origin
              ? embedded
              : await chrome.permissions.contains({ origins: [`${origin}/*`] }).catch(() => false);
          if (granted) {
            const list = await sendMessage("config/voices", {
              provider: activeProvider,
            }).catch(() => undefined);
            if (list) setVoices(list);
          }
        }
      }
      const usage = await sendMessage("cache/usage", undefined).catch(() => undefined);
      if (usage) setCacheUsage(usage);
      const settings = await sendMessage("settings/get", undefined).catch(() => undefined);
      if (settings && !historyLimitDirty.current) setHistoryLimit(settings.historyLimit);
    })();
  }, []);

  function tryServiceUrl(value: string): string | undefined {
    try {
      return parseBaseUrl(value);
    } catch {
      return undefined;
    }
  }

  function tryOrigin(value: string): string | undefined {
    const serviceUrl = tryServiceUrl(value);
    return serviceUrl ? new URL(serviceUrl).origin : undefined;
  }

  function updatePreset(patch: Partial<VoicePreset>): void {
    setPreset((current) => ({ ...current, ...patch }));
  }

  function changeProfile(apiProfile: ApiProfile): void {
    setProvider((current) => ({
      ...current,
      apiProfile,
      baseUrl: PROFILE_DEFAULT_URL[apiProfile],
    }));
    setVoices([]);
    setVoicesLoadedBaseUrl("");
    setMessage("");
    if (apiProfile === "gpt-sovits-fabric-v1") {
      updatePreset({ voiceId: "", voiceName: "" });
    }
  }

  function changeBaseUrl(baseUrl: string): void {
    // 必须比较完整服务地址而不是 origin：同一主机的 /v1 与 /v2 是不同接口，
    // 旧角色 id 不能跨路径复用。
    const previous = tryServiceUrl(provider.baseUrl);
    const next = tryServiceUrl(baseUrl);
    setProvider({ ...provider, baseUrl });
    if (next !== previous || !next) {
      setVoices([]);
      setVoicesLoadedBaseUrl("");
      updatePreset({ voiceId: "", voiceName: "" });
    }
  }

  function selectVoice(id: string): void {
    const voice = voices.find((item) => item.id === id);
    updatePreset({ voiceId: id, voiceName: voice?.name ?? "" });
  }

  async function requestOrigin(): Promise<void> {
    if (embedded || !globalThis.chrome?.permissions?.request) {
      throw new Error("浮层内不能申请主机权限，请打开扩展设置页修改并保存。");
    }
    const origin = new URL(parseBaseUrl(provider.baseUrl)).origin;
    const granted = await chrome.permissions.request({ origins: [`${origin}/*`] });
    if (!granted) throw new Error("未授予该 TTS 服务地址的访问权限");
  }

  async function loadVoices(): Promise<void> {
    setVoiceBusy(true);
    setMessage("");
    try {
      await requestOrigin();
      const list = await sendMessage("config/voices", { provider });
      setVoices(list);
      setVoicesLoadedBaseUrl(provider.baseUrl);
      const first = list[0];
      setPreset((current) => {
        const stillExists = list.some(
          (voice) => voice.id === current.voiceId || voice.name === current.voiceId,
        );
        if (stillExists || !first) return current;
        return { ...current, voiceId: first.id, voiceName: first.name };
      });
      setMessage(`已读取 ${list.length} 个角色，请选择后保存。`);
    } catch (error) {
      setMessage(toUserMessage(error));
    } finally {
      setVoiceBusy(false);
    }
  }

  function validate(): void {
    parseBaseUrl(provider.baseUrl);
    if (isFabric) {
      if (!preset.voiceId?.trim()) throw new Error("请先点击“读取角色”，选择一个 Fabric 角色");
      if (!voicesLoadedBaseUrl) throw new Error("请先读取当前服务的角色列表");
      if (tryServiceUrl(provider.baseUrl) !== tryServiceUrl(voicesLoadedBaseUrl)) {
        throw new Error("服务地址已变更，请重新读取角色后再保存或试听");
      }
      return;
    }
    if (!preset.promptAudioPath?.trim()) {
      throw new Error("旧 /tts 接口需要填写服务端可读取的参考音频路径");
    }
  }

  async function save(event: FormEvent): Promise<void> {
    event.preventDefault();
    try {
      validate();
      await requestOrigin();
      const normalized = normalizePresetForSave(preset);
      // 只有合成相关字段真的变了才递增 revision，避免每次保存都作废全部音频缓存。
      const next: VoicePreset = {
        ...normalized,
        revision: nextPresetRevision(savedPreset, normalized),
      };
      await sendMessage("config/save", { provider, preset: next });
      setPreset(next);
      setSavedPreset(next);
      setMessage("设置已保存。");
    } catch (error) {
      setMessage(toUserMessage(error));
    }
  }

  async function test(): Promise<void> {
    setTesting(true);
    setMessage("");
    try {
      validate();
      await requestOrigin();
      const result = await sendMessage("config/test", {
        provider,
        preset: normalizePresetForSave(preset),
      });
      setMessage(`${result.message}（${result.latencyMs} ms）`);
    } catch (error) {
      setMessage(toUserMessage(error));
    } finally {
      setTesting(false);
    }
  }

  async function changeHistoryLimit(value: number): Promise<void> {
    const next = clampHistoryLimit(value);
    setHistoryLimit(next);
    try {
      const settings = await sendMessage("settings/update", { historyLimit: next });
      setHistoryLimit(settings.historyLimit);
      setMessage(next === 0 ? "历史记录已关闭。" : `历史记录保留 ${next} 条。`);
    } catch (error) {
      setMessage(toUserMessage(error));
    }
  }

  async function clearCache(): Promise<void> {
    setCacheBusy(true);
    try {
      await sendMessage("cache/clear", undefined);
      const usage = await sendMessage("cache/usage", undefined);
      setCacheUsage(usage);
      setMessage("音频缓存已清空。");
    } catch (error) {
      setMessage(toUserMessage(error));
    } finally {
      setCacheBusy(false);
    }
  }

  return (
    <section className="reader-options">
      {embedded && (
        <p className="reader-options__hint">
          浮层内只读展示声音配置。
          <button
            type="button"
            className="reader-options__secondary"
            onClick={() => void sendMessage("workbench/open", { tab: "settings" })}
          >
            打开完整设置
          </button>
        </p>
      )}
      <div className="reader-options__intro">
        <span className="reader-options__eyebrow">声音与接口</span>
        <h2>让文章听起来像你想要的</h2>
        <p>使用本机 Fabric 合成语音。角色参考音频由 Fabric 按角色管理。</p>
      </div>
      <form onSubmit={(event) => void save(event)}>
        <div className="reader-options__group">
          <h3>连接</h3>
          <label>
            接口类型
            <select
              value={provider.apiProfile}
              onChange={(event) => changeProfile(event.target.value as ApiProfile)}
            >
              {(Object.keys(PROFILE_LABELS) as ApiProfile[]).map((profile) => (
                <option key={profile} value={profile}>
                  {PROFILE_LABELS[profile]}
                </option>
              ))}
            </select>
          </label>
          {!isFabric && (
            <p className="reader-options__hint reader-options__hint--warning" role="status">
              {EXPERIMENTAL_PROFILE_HINT}
            </p>
          )}
          <label>
            服务地址
            <input
              required
              value={provider.baseUrl}
              onChange={(event) => changeBaseUrl(event.target.value)}
            />
          </label>
          <p className="reader-options__hint">Fabric 地址需包含 /v1，默认端口 9881。</p>
          <label>
            请求超时（秒）
            <input
              type="number"
              min="1"
              step="1"
              value={provider.timeoutMs / 1000}
              onChange={(event) =>
                setProvider({ ...provider, timeoutMs: Number(event.target.value) * 1000 })
              }
            />
          </label>
        </div>

        <div className="reader-options__group">
          <h3>声音</h3>
          <label>
            声音预设名称
            <input
              required
              value={preset.name}
              onChange={(event) => updatePreset({ name: event.target.value })}
            />
          </label>
          {isFabric ? (
            <>
              <label>
                角色
                <select
                  value={preset.voiceId ?? ""}
                  onChange={(event) => selectVoice(event.target.value)}
                >
                  <option value="">请先读取角色</option>
                  {preset.voiceId && !voices.some((voice) => voice.id === preset.voiceId) && (
                    <option value={preset.voiceId}>
                      {preset.voiceName || preset.voiceId}（未读取）
                    </option>
                  )}
                  {voices.map((voice) => (
                    <option key={voice.id} value={voice.id}>
                      {voice.name}（{voice.id}）
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="reader-options__secondary"
                type="button"
                disabled={voiceBusy}
                onClick={() => void loadVoices()}
              >
                {voiceBusy ? "读取中…" : "读取角色"}
              </button>
            </>
          ) : (
            <>
              <label>
                服务端参考音频路径
                <input
                  required
                  value={preset.promptAudioPath ?? ""}
                  onChange={(event) => updatePreset({ promptAudioPath: event.target.value })}
                />
              </label>
              <label>
                参考音频文本
                <textarea
                  value={preset.promptText}
                  onChange={(event) => updatePreset({ promptText: event.target.value })}
                />
              </label>
            </>
          )}
          <AdvancedParamsPanel preset={preset} isFabric={isFabric} onChange={updatePreset} />
        </div>
        <div className="reader-options__actions">
          <button className="reader-options__primary" type="submit" disabled={embedded}>
            保存配置
          </button>
          <button type="button" disabled={testing || embedded} onClick={() => void test()}>
            {testing ? "测试中…" : "连接测试与试听"}
          </button>
        </div>
      </form>
      <div className="reader-options__storage">
        <div>
          <h3>本地存储</h3>
          <p>
            音频缓存 {formatBytes(cacheUsage.bytes)} / {formatBytes(cacheUsage.limitBytes)}
          </p>
        </div>
        <button type="button" disabled={cacheBusy} onClick={() => void clearCache()}>
          {cacheBusy ? "清空中…" : "清空音频缓存"}
        </button>
        <label>
          历史记录条数（0–50）
          <input
            type="number"
            min="0"
            max="50"
            value={historyLimit}
            onChange={(event) => {
              historyLimitDirty.current = true;
              setHistoryLimit(Number(event.target.value));
            }}
            onBlur={(event) => void changeHistoryLimit(Number(event.target.value))}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void changeHistoryLimit(Number(event.currentTarget.value));
              }
            }}
          />
        </label>
      </div>
      {message && (
        <p className="reader-options__message" role="status" aria-live="polite">
          {message}
        </p>
      )}
    </section>
  );
}
