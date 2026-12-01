import { db } from "@/storage/db";
import { sendMessage } from "@/messaging/client";
import { AppError } from "@/utils/errors";
import { toUserMessage } from "@/utils/error-messages";

interface PlayRequest {
  cacheKey: string;
  sessionId: string;
  ordinal: number;
  playbackRate: number;
  volume: number;
  autoPlay: boolean;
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
      (message: { protocolVersion?: number; type?: string; payload?: unknown }) => {
        if (message.protocolVersion !== 1) return;
        if (message.type === "offscreen/play") {
          const request = message.payload as PlayRequest;
          void this.play(request).catch((error) => {
            // 只上报仍对应当前请求的错误；被 stop()/新 play 取代的旧请求静默丢弃。
            if (this.sessionId === request.sessionId && this.ordinal === request.ordinal) {
              void this.emit("error", toUserMessage(error));
            }
          });
        }
        if (message.type === "offscreen/control") {
          const request = message.payload as {
            action: "pause" | "resume" | "stop";
            playbackRate?: number;
            volume?: number;
          };
          if (request.playbackRate !== undefined) this.audio.playbackRate = request.playbackRate;
          if (request.volume !== undefined) this.audio.volume = request.volume;
          if (request.action === "pause") {
            this.autoPlay = false;
            this.audio.pause();
          }
          if (request.action === "resume") {
            this.autoPlay = true;
            void this.audio.play().catch((error) => this.emit("error", toUserMessage(error)));
          }
          if (request.action === "stop") this.stop();
        }
        if (message.type === "offscreen/voice-test") {
          const request = message.payload as { cacheKey: string };
          void this.playTest(request.cacheKey).catch((error) => {
            console.error("[Reader] 试听失败", error);
            void this.emitVoiceTestError(toUserMessage(error));
          });
        }
      },
    );
  }

  private async play(request: PlayRequest): Promise<void> {
    // 先使所有在途的 play() 失效，再开始本次加载。
    this.stop();
    this.stopTest(true);
    const sequence = this.loadSequence;
    this.autoPlay = request.autoPlay;
    this.sessionId = request.sessionId;
    this.ordinal = request.ordinal;
    this.lastProgressSecond = -1;
    this.audio.playbackRate = request.playbackRate;
    this.audio.volume = request.volume;
    // 用 cacheKey 向后台读 Blob；JSON 消息不携带 Base64。
    const record = await db.audioCache.get(request.cacheKey);
    if (sequence !== this.loadSequence) return; // 已被更新的 play/stop 取代，静默丢弃
    if (!record) throw new AppError("AUDIO_CACHE_MISS", "待播放音频缓存不存在");

    this.objectUrl = URL.createObjectURL(record.blob);
    this.audio.src = this.objectUrl;
    if (this.autoPlay) await this.audio.play();
    else this.audio.pause();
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
        protocolVersion: 1,
        type: "reader:voice-test-error",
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
    this.stopTest(true);
    const record = await db.audioCache.get(cacheKey);
    if (!record) throw new AppError("AUDIO_CACHE_MISS", "试听音频缓存不存在");

    this.testCacheKey = cacheKey;
    this.testObjectUrl = URL.createObjectURL(record.blob);
    const audio = new Audio(this.testObjectUrl);
    this.testAudio = audio;
    audio.addEventListener("ended", () => void this.finishTest(cacheKey));
    audio.addEventListener("error", () => void this.finishTest(cacheKey));
    await audio.play();
  }

  private async finishTest(cacheKey: string): Promise<void> {
    if (this.testCacheKey !== cacheKey) return;
    this.stopTest();
    await this.deleteTestCache(cacheKey);
  }

  private stopTest(cleanup = false): void {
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
