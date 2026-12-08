import { db } from "@/storage/db";
import { isVoiceTestCacheKey } from "@/core/cache/voice-test-key";
import { sendMessage } from "@/messaging/client";
import { PROTOCOL_VERSION, type MessageMap } from "@/messaging/protocol";
import { VOICE_TEST_ERROR } from "@/messaging/events";
import { isSenderAllowed } from "@/messaging/sender-policy";
import { validatePayload } from "@/messaging/validate";
import { AppError } from "@/utils/errors";
import { toUserMessage } from "@/utils/error-messages";

type PlayRequest = MessageMap["offscreen/play"]["request"];

const OFFSCREEN_MESSAGE_TYPES = [
  "offscreen/play",
  "offscreen/control",
  "offscreen/voice-test",
] as const;

type OffscreenMessageType = (typeof OFFSCREEN_MESSAGE_TYPES)[number];

function isOffscreenMessageType(type: string): type is OffscreenMessageType {
  return (OFFSCREEN_MESSAGE_TYPES as readonly string[]).includes(type);
}

export class AudioPlayer {
  private audio = new Audio();
  private objectUrl: string | undefined;
  private sessionId = "";
  private ordinal = -1;
  private autoPlay = true;
  private lastProgressSecond = -1;
  private loadSequence = 0;

  private testAudio: HTMLAudioElement | undefined;
  private testObjectUrl: string | undefined;
  private testCacheKey: string | undefined;
  private testPlaySequence = 0;
  private playToken = 0;

  constructor() {
    this.audio.preload = "auto";
    this.audio.addEventListener("ended", () => void this.emit("ended"));
    this.audio.addEventListener("error", () => this.emit("error", this.mediaErrorMessage()));
    this.audio.addEventListener("timeupdate", () => {
      const second = Math.floor(this.audio.currentTime);
      if (second === this.lastProgressSecond) return;
      this.lastProgressSecond = second;
      void this.emit("timeupdate");
    });
    chrome.runtime.onMessage.addListener(
      (
        message: { protocolVersion?: number; type?: string; payload?: unknown },
        sender,
        sendResponse,
      ) => {
        if (message.protocolVersion !== PROTOCOL_VERSION) return;
        if (typeof message.type !== "string" || !isOffscreenMessageType(message.type)) return;
        // 播放/试听只允许扩展自身上下文发起；内容脚本（sender.tab 存在）不能直接驱动 Offscreen。
        if (!isSenderAllowed(message.type, sender)) return;
        const type = message.type;
        const payload = message.payload;

        if (type === "offscreen/play") {
          if (!validatePayload("offscreen/play", payload)) {
            sendResponse({ applied: false, sessionId: "", ordinal: -1 });
            return true;
          }
          void this.play(payload)
            .then((applied) =>
              sendResponse({
                applied,
                sessionId: payload.sessionId,
                ordinal: payload.ordinal,
              }),
            )
            .catch(() => sendResponse({ applied: false }));
          return true;
        }
        if (type === "offscreen/control") {
          if (!validatePayload("offscreen/control", payload)) {
            sendResponse({ ...this.playbackState(), loaded: false });
            return true;
          }
          void this.control(payload)
            .then(sendResponse)
            .catch(() => sendResponse({ ...this.playbackState(), loaded: false }));
          return true;
        }
        if (!validatePayload("offscreen/voice-test", payload)) {
          void this.emitVoiceTestError("试听请求无效");
          return;
        }
        const { cacheKey } = payload;
        if (!isVoiceTestCacheKey(cacheKey)) {
          void this.emitVoiceTestError("试听请求无效");
          return;
        }
        void this.playTest(cacheKey).catch((error) => {
          console.error("[Reader] 试听失败", error);
          void this.emitVoiceTestError(toUserMessage(error));
        });
      },
    );
  }

  private playbackState(): {
    loaded: boolean;
    sessionId: string;
    ordinal: number;
    offsetMs: number;
  } {
    return {
      loaded: Boolean(this.sessionId && this.audio.getAttribute("src")),
      sessionId: this.sessionId,
      ordinal: this.ordinal,
      offsetMs: this.audio.currentTime * 1000,
    };
  }

  private async control(request: {
    action: "pause" | "resume" | "stop";
    playbackRate?: number;
    volume?: number;
    sessionId?: string;
    ordinal?: number;
  }): Promise<ReturnType<AudioPlayer["playbackState"]>> {
    if (request.playbackRate !== undefined) this.audio.playbackRate = request.playbackRate;
    if (request.volume !== undefined) this.audio.volume = request.volume;
    if (request.action === "stop") {
      this.stop();
      return this.playbackState();
    }
    if (request.action === "pause") {
      this.autoPlay = false;
      this.audio.pause();
      return this.playbackState();
    }

    // 直接恢复只允许作用于后台期望的同一句，避免误播另一会话。
    if (
      !this.sessionId ||
      !this.audio.getAttribute("src") ||
      (request.sessionId !== undefined && request.sessionId !== this.sessionId) ||
      (request.ordinal !== undefined && request.ordinal !== this.ordinal)
    ) {
      return this.playbackState();
    }
    this.autoPlay = true;
    const sequence = this.loadSequence;
    await this.audio.play();
    if (sequence !== this.loadSequence) return this.playbackState();
    return this.playbackState();
  }

  private async play(request: PlayRequest): Promise<boolean> {
    const token = ++this.playToken;
    // 先使所有在途的 play() 失效，再开始本次加载。
    this.stop();
    this.stopTest(true);
    const sequence = this.loadSequence;
    try {
      this.autoPlay = request.autoPlay;
      this.sessionId = request.sessionId;
      this.ordinal = request.ordinal;
      this.lastProgressSecond = -1;
      this.audio.playbackRate = request.playbackRate;
      this.audio.volume = request.volume;
      // 用 cacheKey 向后台读 Blob；JSON 消息不携带 Base64。
      const record = await db.audioCache.get(request.cacheKey);
      if (token !== this.playToken || sequence !== this.loadSequence) return false;
      if (!record) throw new AppError("AUDIO_CACHE_MISS", "待播放音频缓存不存在");

      this.objectUrl = URL.createObjectURL(record.blob);
      this.audio.src = this.objectUrl;
      if (request.offsetMs !== undefined && Number.isFinite(request.offsetMs)) {
        this.audio.currentTime = Math.max(0, request.offsetMs / 1000);
      }
      if (this.autoPlay) await this.audio.play();
      else this.audio.pause();
      return token === this.playToken && sequence === this.loadSequence;
    } catch (error) {
      // 被新 play/stop 取代时，播放被中止属于预期，不应把新会话标成失败。
      if (token !== this.playToken || sequence !== this.loadSequence) return false;
      if (this.sessionId === request.sessionId && this.ordinal === request.ordinal) {
        void this.emit("error", toUserMessage(error));
      }
      return false;
    }
  }

  /** HTMLMediaElement 的 error.message 通常为空，按 MediaError.code 给出可操作提示。 */
  private mediaErrorMessage(): string {
    const code = this.audio.error?.code;
    if (code === MediaError.MEDIA_ERR_ABORTED) return "音频播放已取消。";
    if (code === MediaError.MEDIA_ERR_NETWORK) {
      return "音频加载失败，请检查网络或重新生成当前句。";
    }
    if (code === MediaError.MEDIA_ERR_DECODE) {
      return "音频解码失败，缓存可能已损坏。请在设置中清空音频缓存后重试。";
    }
    if (code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED) {
      return "浏览器不支持该音频格式，请确认 GPT-SoVITS 返回的是完整 WAV。";
    }
    return "音频播放失败，请重试当前句；若仍失败，请在设置中清空音频缓存。";
  }

  private async emitVoiceTestError(error: string): Promise<void> {
    await chrome.runtime
      .sendMessage({
        protocolVersion: PROTOCOL_VERSION,
        type: VOICE_TEST_ERROR,
        requestId: crypto.randomUUID(),
        payload: { error },
      })
      .catch(() => undefined);
  }

  private stop(): void {
    this.loadSequence++;
    this.audio.pause();
    this.audio.removeAttribute("src");
    this.audio.load();
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = undefined;
    this.sessionId = "";
    this.ordinal = -1;
    this.lastProgressSecond = -1;
  }

  private async playTest(cacheKey: string): Promise<void> {
    if (!isVoiceTestCacheKey(cacheKey)) throw new AppError("INVALID_CACHE_KEY", "试听缓存键无效");
    this.stopTest(true);
    const sequence = ++this.testPlaySequence;
    const record = await db.audioCache.get(cacheKey);
    if (!record) throw new AppError("AUDIO_CACHE_MISS", "试听音频缓存不存在");
    if (sequence !== this.testPlaySequence) return;

    this.testCacheKey = cacheKey;
    this.testObjectUrl = URL.createObjectURL(record.blob);
    const audio = new Audio(this.testObjectUrl);
    this.testAudio = audio;
    audio.addEventListener("ended", () => void this.finishTest(cacheKey));
    audio.addEventListener("error", () => void this.finishTest(cacheKey));
    try {
      await audio.play();
    } catch (error) {
      if (this.testCacheKey === cacheKey) void this.finishTest(cacheKey);
      throw error;
    }
  }

  private async finishTest(cacheKey: string): Promise<void> {
    if (this.testCacheKey !== cacheKey) return;
    this.stopTest();
    await this.deleteTestCache(cacheKey);
  }

  private stopTest(cleanup = false): void {
    this.testPlaySequence++;
    if (this.testAudio) {
      this.testAudio.pause();
      this.testAudio.removeAttribute("src");
      this.testAudio.load();
      this.testAudio = undefined;
    }
    if (this.testObjectUrl) {
      URL.revokeObjectURL(this.testObjectUrl);
      this.testObjectUrl = undefined;
    }
    if (cleanup && this.testCacheKey) void this.deleteTestCache(this.testCacheKey);
    this.testCacheKey = undefined;
  }

  private async deleteTestCache(cacheKey: string): Promise<void> {
    if (!isVoiceTestCacheKey(cacheKey)) return;
    await db.transaction("rw", [db.audioCache, db.audioCacheMeta], async () => {
      await db.audioCache.delete(cacheKey);
      await db.audioCacheMeta.delete(cacheKey);
    });
  }

  private async emit(event: "ended" | "error" | "timeupdate", error?: string): Promise<void> {
    if (!this.sessionId) return;
    await sendMessage("offscreen/event", {
      event,
      sessionId: this.sessionId,
      ordinal: this.ordinal,
      offsetMs: this.audio.currentTime * 1000,
      ...(error ? { error } : {}),
    }).catch(() => undefined);
  }
}

export const audioPlayer = new AudioPlayer();
