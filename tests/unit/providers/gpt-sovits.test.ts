import { describe, expect, it, vi } from "vitest";
import { parseAudioResponse } from "@/providers/gpt-sovits/response-parser";
import {
  mapFabricSpeechRequest,
  mapSynthesizeRequest,
} from "@/providers/gpt-sovits/request-mapper";
import { apiFetch } from "@/providers/gpt-sovits/api-client";
import { listFabricVoices, parseVoicesPayload } from "@/providers/gpt-sovits/fabric-client";
import { GptSovitsProvider } from "@/providers/gpt-sovits/adapter";
import { DEFAULT_PRESET } from "@/types/settings";
import type { ProviderConfig, VoicePreset } from "@/types/provider";

const FABRIC_PROVIDER: ProviderConfig = {
  id: "local-gpt-sovits",
  type: "gpt-sovits",
  name: "本机 GPT-SoVITS Fabric",
  baseUrl: "http://127.0.0.1:9881/v1",
  apiProfile: "gpt-sovits-fabric-v1",
  timeoutMs: 5000,
};

const FABRIC_PRESET: VoicePreset = {
  ...DEFAULT_PRESET,
  voiceId: "role",
  voiceName: "三处理-コユキ",
};

function abortableBody(
  signal: AbortSignal | null | undefined,
  chunk?: Uint8Array,
): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      if (chunk) controller.enqueue(chunk);
      if (!signal) return;
      const onAbort = () => {
        try {
          controller.error(signal.reason ?? new DOMException("Aborted", "AbortError"));
        } catch {
          // 流可能已经关闭或出错。
        }
      };
      if (signal.aborted) onAbort();
      else signal.addEventListener("abort", onAbort, { once: true });
    },
  });
}

function stubFetchWithAbortableBody(): () => void {
  const original = globalThis.fetch;
  globalThis.fetch = (_input, init) =>
    Promise.resolve(
      new Response(abortableBody(init?.signal, new Uint8Array(8)), {
        headers: { "Content-Type": "audio/wav" },
      }),
    );
  return () => {
    globalThis.fetch = original;
  };
}

describe("GPT-SoVITS Provider", () => {
  it("校验 WAV 文件签名而不是只相信 Content-Type", async () => {
    const header = new Uint8Array(44);
    header.set(new TextEncoder().encode("RIFF"), 0);
    header.set(new TextEncoder().encode("WAVE"), 8);
    const response = new Response(header, { headers: { "Content-Type": "audio/wav" } });
    await expect(parseAudioResponse(response)).resolves.toMatchObject({
      mimeType: "audio/wav",
      byteSize: 44,
    });
  });

  it("拒绝 JSON 错误体伪装成音频", async () => {
    const response = new Response('{"error":"bad request"}', {
      headers: { "Content-Type": "application/json" },
    });
    await expect(parseAudioResponse(response)).rejects.toMatchObject({ code: "INVALID_AUDIO" });
  });

  it("没有 Content-Length 时也按流式累计拒绝超限音频", async () => {
    const chunk = new Uint8Array(64 * 1024);
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        // 有限流：即使实现漏掉上限检查，测试也会结束而不是无限拉取。
        if (sent > 65 * 1024 * 1024) {
          controller.close();
          return;
        }
        sent += chunk.length;
        controller.enqueue(chunk);
      },
    });
    // 不设置 content-length，模拟 chunked 响应：只能靠累计字节数拦截。
    const response = new Response(stream, { headers: { "Content-Type": "audio/wav" } });
    await expect(parseAudioResponse(response)).rejects.toMatchObject({ code: "AUDIO_TOO_LARGE" });
    expect(sent).toBeGreaterThan(64 * 1024 * 1024);
  });

  it("角色列表没有 Content-Length 时同样限制在 512 KB", async () => {
    const restore = globalThis.fetch;
    const chunk = new Uint8Array(64 * 1024).fill(0x20);
    let sent = 0;
    globalThis.fetch = () =>
      Promise.resolve(
        new Response(
          new ReadableStream<Uint8Array>({
            pull(controller) {
              if (sent > 600 * 1024) {
                controller.close();
                return;
              }
              sent += chunk.length;
              controller.enqueue(chunk);
            },
          }),
          { headers: { "Content-Type": "application/json" } },
        ),
      );
    try {
      await expect(listFabricVoices(FABRIC_PROVIDER)).rejects.toMatchObject({
        code: "INVALID_VOICES",
        message: expect.stringContaining("512 KB"),
      });
    } finally {
      globalThis.fetch = restore;
    }
  });

  it("拒绝跟随重定向，避免 POST 请求体被带到其它地址", async () => {
    const restore = globalThis.fetch;
    let redirectMode: RequestRedirect | undefined;
    globalThis.fetch = (_input, init) => {
      redirectMode = init?.redirect;
      return Promise.resolve(
        new Response(null, { status: 302, headers: { Location: "http://evil.example/v1" } }),
      );
    };
    try {
      await expect(
        apiFetch("/tts", "http://127.0.0.1:9880", 5000, { method: "POST" }, undefined, (r) =>
          r.text(),
        ),
      ).rejects.toMatchObject({ code: "UPSTREAM_REDIRECT" });
      expect(redirectMode).toBe("manual");
    } finally {
      globalThis.fetch = restore;
    }
  });

  it("映射 API v2 请求字段", () => {
    const request = mapSynthesizeRequest("你好", {
      ...DEFAULT_PRESET,
      promptAudioPath: "D:\\ref.wav",
      promptText: "参考文本",
      auxReferencePaths: ["D:\\aux.wav"],
      inferenceParams: {
        ...DEFAULT_PRESET.inferenceParams,
        seed: 42,
        repetitionPenalty: 1.1,
        sampleSteps: 16,
        fragmentInterval: 0.2,
        superSampling: true,
      },
    });
    expect(request).toMatchObject({
      text: "你好",
      text_lang: "zh",
      ref_audio_path: "D:\\ref.wav",
      aux_ref_audio_paths: ["D:\\aux.wav"],
      repetition_penalty: 1.1,
      sample_steps: 16,
      seed: 42,
      fragment_interval: 0.2,
      super_sampling: true,
      media_type: "wav",
      streaming_mode: false,
    });
  });

  it("超时覆盖响应体读取：收到响应头后 body 挂起也会超时", async () => {
    const restore = stubFetchWithAbortableBody();
    try {
      await expect(
        apiFetch("/tts", "http://127.0.0.1:9880", 40, {}, undefined, (response) => response.blob()),
      ).rejects.toMatchObject({ code: "TIMEOUT" });
    } finally {
      restore();
    }
  });

  it("即使 consume 不响应 abort，超时也能结束调用", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = () =>
      Promise.resolve(
        new Response(new Uint8Array(8), { headers: { "Content-Type": "audio/wav" } }),
      );
    try {
      await expect(
        apiFetch(
          "/tts",
          "http://127.0.0.1:9880",
          40,
          {},
          undefined,
          () => new Promise(() => undefined),
        ),
      ).rejects.toMatchObject({ code: "TIMEOUT" });
    } finally {
      globalThis.fetch = original;
    }
  });

  it("父 AbortSignal 可以中止响应体读取", async () => {
    const restore = stubFetchWithAbortableBody();
    try {
      const controller = new AbortController();
      const pending = apiFetch(
        "/tts",
        "http://127.0.0.1:9880",
        10_000,
        {},
        controller.signal,
        (response) => response.blob(),
      );
      controller.abort();
      await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    } finally {
      restore();
    }
  });

  it("无效服务地址返回 INVALID_URL 而不是 NETWORK_ERROR", async () => {
    await expect(
      apiFetch("/tts", "not a url", 1000, {}, undefined, () => Promise.resolve(null)),
    ).rejects.toMatchObject({ code: "INVALID_URL" });
  });

  it("请求前归一化地址并剥除多余尾斜杠、query 和 hash", async () => {
    const original = globalThis.fetch;
    let capturedUrl = "";
    globalThis.fetch = (input) => {
      capturedUrl =
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      return Promise.resolve(new Response("ok"));
    };
    try {
      await apiFetch(
        "/tts",
        "HTTP://EXAMPLE.COM:80/v1///?debug=true#fragment",
        1000,
        {},
        undefined,
        (response) => response.text(),
      );
    } finally {
      globalThis.fetch = original;
    }
    expect(capturedUrl).toBe("http://example.com/v1/tts");
  });

  it("错误响应只读取前 300 字节", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = () => Promise.resolve(new Response("x".repeat(4096), { status: 400 }));
    try {
      await expect(
        apiFetch("/tts", "http://127.0.0.1:9880", 1000, {}, undefined, () => Promise.resolve(null)),
      ).rejects.toSatisfy((error: unknown) => {
        return (
          error instanceof Error &&
          error.message.includes("x".repeat(300)) &&
          !error.message.includes("x".repeat(301))
        );
      });
    } finally {
      globalThis.fetch = original;
    }
  });

  it("长结构化错误体保留错误码，日志消息仍截断为 300 字节", async () => {
    const original = globalThis.fetch;
    const body = JSON.stringify({ error: { message: "x".repeat(400), code: "busy" } });
    globalThis.fetch = () => Promise.resolve(new Response(body, { status: 429 }));
    try {
      await expect(
        apiFetch("/tts", "http://127.0.0.1:9880", 1000, {}, undefined, () => Promise.resolve(null)),
      ).rejects.toSatisfy((error: unknown) => {
        return (
          error instanceof Error &&
          "code" in error &&
          error.code === "UPSTREAM_busy" &&
          error.message.includes("x".repeat(300)) &&
          !error.message.includes("x".repeat(301))
        );
      });
    } finally {
      globalThis.fetch = original;
    }
  });

  it("映射 Fabric OpenAI 兼容请求字段", () => {
    const request = mapFabricSpeechRequest("你好", {
      ...FABRIC_PRESET,
      inferenceParams: { speedFactor: 1.25 },
    });
    expect(request).toEqual({
      model: "gpt-sovits",
      voice: "role",
      input: "你好",
      response_format: "wav",
      speed: 1.25,
    });
  });

  it("未选择角色时拒绝合成", () => {
    expect(() => mapFabricSpeechRequest("你好", { ...DEFAULT_PRESET, voiceId: "" })).toThrowError(
      /尚未选择/,
    );
  });

  it("超过 4096 字符时拒绝合成", () => {
    expect(() => mapFabricSpeechRequest("甲".repeat(4097), FABRIC_PRESET)).toThrowError(/4096/);
  });

  it("语速夹紧到 0.5–2.0", () => {
    expect(
      mapFabricSpeechRequest("你好", {
        ...FABRIC_PRESET,
        inferenceParams: { speedFactor: 9 },
      }).speed,
    ).toBe(2);
    expect(
      mapFabricSpeechRequest("你好", {
        ...FABRIC_PRESET,
        inferenceParams: { speedFactor: 0.1 },
      }).speed,
    ).toBe(0.5);
  });

  it("解析 Fabric 角色列表并去重", () => {
    expect(
      parseVoicesPayload({
        voices: [
          { id: "role", name: "三处理-コユキ" },
          { id: "role", name: "重复角色" },
          { id: "", name: "无效" },
          { id: "rur_v1" },
        ],
      }),
    ).toEqual([
      { id: "role", name: "三处理-コユキ" },
      { id: "rur_v1", name: "rur_v1" },
    ]);
    expect(() => parseVoicesPayload({ nope: true })).toThrowError(/格式无法识别/);
  });

  it("Fabric 合成请求打到 /v1/audio/speech 且字段符合 OpenAI 兼容接口", async () => {
    const original = globalThis.fetch;
    let capturedUrl = "";
    let capturedBody: unknown;
    globalThis.fetch = (input, init) => {
      capturedUrl =
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      capturedBody =
        typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;
      const header = new Uint8Array(44);
      header.set(new TextEncoder().encode("RIFF"), 0);
      header.set(new TextEncoder().encode("WAVE"), 8);
      return Promise.resolve(new Response(header, { headers: { "Content-Type": "audio/wav" } }));
    };
    try {
      await new GptSovitsProvider().synthesize({
        provider: FABRIC_PROVIDER,
        preset: FABRIC_PRESET,
        text: "你好",
        signal: new AbortController().signal,
      });
    } finally {
      globalThis.fetch = original;
    }

    expect(capturedUrl).toBe("http://127.0.0.1:9881/v1/audio/speech");
    expect(capturedBody).toMatchObject({
      model: "gpt-sovits",
      voice: "role",
      input: "你好",
      response_format: "wav",
    });
  });

  it("Fabric 的 OpenAI 风格错误体映射为 UPSTREAM code", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = () =>
      Promise.resolve(
        new Response(JSON.stringify({ error: { code: "busy", message: "queue timeout" } }), {
          status: 429,
          headers: { "Content-Type": "application/json" },
        }),
      );
    try {
      await expect(
        apiFetch(
          "/audio/speech",
          "http://127.0.0.1:9881/v1",
          1000,
          { method: "POST" },
          undefined,
          () => Promise.resolve(null),
        ),
      ).rejects.toMatchObject({ code: "UPSTREAM_busy", retryable: true });
    } finally {
      globalThis.fetch = original;
    }
  });

  it("重试上报实际请求次数，取消不计入调用", async () => {
    const { withRetry } = await import("@/core/queue/retry-policy");
    const calls: number[] = [];
    await withRetry(
      () => Promise.resolve("ok"),
      new AbortController().signal,
      (count) => calls.push(count),
    );
    expect(calls).toEqual([1]);

    const controller = new AbortController();
    controller.abort();
    const onAttempt = vi.fn();
    await expect(
      withRetry(() => Promise.resolve(), controller.signal, onAttempt),
    ).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(onAttempt).not.toHaveBeenCalled();
  });
});
