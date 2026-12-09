/**
 * 本地 GPT-SoVITS Fabric 替身（OpenAI 兼容的最小实现）。
 *
 * 只实现扩展会用到的两个端点：
 *   GET  /v1/audio/voices  -> {"voices":[{"id":"e2e-voice","name":"E2E Voice"}]}
 *   POST /v1/audio/speech  -> 200 audio/wav（合法 PCM WAV，不是空壳）
 *
 * 端口用 0 交给系统分配，监听后的实际地址写到 READY_FILE，
 * 让 Playwright 的 webServer 与测试共享，不会撞上开发用的 9881。
 *
 * 额外提供 GET /__state 供测试断言请求次数与最近一次请求体；
 * 该端点不在扩展代码里使用，只用于测试诊断。
 */
import { createServer } from "node:http";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const READY_FILE = process.env.MOCK_TTS_READY_FILE;
const HOST = "127.0.0.1";

const SAMPLE_RATE = 16_000;
const CHANNELS = 1;
const BITS_PER_SAMPLE = 16;
const DURATION_SECONDS = 1.2;
const FREQUENCY_HZ = 440;

/** 生成 16-bit PCM 单声道正弦波，返回完整 RIFF/WAVE 字节。 */
function buildWav() {
  const frameCount = Math.round(SAMPLE_RATE * DURATION_SECONDS);
  const dataSize = frameCount * CHANNELS * (BITS_PER_SAMPLE / 8);
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write("RIFF", 0, "ascii");
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8, "ascii");
  buffer.write("fmt ", 12, "ascii");
  buffer.writeUInt32LE(16, 16); // PCM fmt chunk size
  buffer.writeUInt16LE(1, 20); // audio format: PCM
  buffer.writeUInt16LE(CHANNELS, 22);
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * CHANNELS * (BITS_PER_SAMPLE / 8), 28); // byte rate
  buffer.writeUInt16LE(CHANNELS * (BITS_PER_SAMPLE / 8), 32); // block align
  buffer.writeUInt16LE(BITS_PER_SAMPLE, 34);
  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(dataSize, 40);

  // 加淡入淡出，避免某些解码器对首尾突变敏感。
  const fadeFrames = Math.min(Math.round(SAMPLE_RATE * 0.02), Math.floor(frameCount / 2));
  for (let i = 0; i < frameCount; i += 1) {
    const t = i / SAMPLE_RATE;
    let amplitude = 0.35;
    if (i < fadeFrames) amplitude *= i / fadeFrames;
    if (i >= frameCount - fadeFrames) amplitude *= (frameCount - i) / fadeFrames;
    const sample = Math.round(Math.sin(2 * Math.PI * FREQUENCY_HZ * t) * amplitude * 32767);
    buffer.writeInt16LE(sample, 44 + i * 2);
  }
  return buffer;
}

const WAV = buildWav();

const state = {
  voiceRequests: 0,
  speechRequests: 0,
  lastSpeechBody: undefined,
  /** 最近请求过的文本，用于断言某个来源没有被送去合成。 */
  speechInputs: [],
  pauseSpeech: false,
  speechDelayMs: 0,
  speechRequestsStarted: 0,
};

function sendJson(response, status, body) {
  const payload = Buffer.from(JSON.stringify(body));
  response.writeHead(status, {
    "Content-Type": "application/json",
    "Content-Length": payload.length,
    "Access-Control-Allow-Origin": "*",
  });
  response.end(payload);
}

async function readBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", `http://${HOST}`);

  if (request.method === "OPTIONS") {
    response.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type,Accept",
    });
    response.end();
    return;
  }

  if (request.method === "GET" && url.pathname === "/v1/audio/voices") {
    state.voiceRequests += 1;
    sendJson(response, 200, {
      voices: [{ id: "e2e-voice", name: "E2E Voice" }],
    });
    return;
  }

  if (request.method === "POST" && url.pathname === "/v1/audio/speech") {
    state.speechRequests += 1;
    state.speechRequestsStarted += 1;
    const raw = await readBody(request);
    state.lastSpeechBody = raw;
    if (state.pauseSpeech || state.speechDelayMs > 0) {
      await new Promise((resolve) =>
        setTimeout(resolve, state.pauseSpeech ? 60_000 : state.speechDelayMs),
      );
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      sendJson(response, 400, { error: { code: "bad_json", message: "请求体不是 JSON" } });
      return;
    }
    if (typeof parsed?.input !== "string" || !parsed.input.trim()) {
      sendJson(response, 400, { error: { code: "empty_input", message: "input 为空" } });
      return;
    }
    state.speechInputs.push(parsed.input);
    if (state.speechInputs.length > 200) state.speechInputs.shift();
    if (parsed?.response_format !== "wav") {
      sendJson(response, 400, {
        error: { code: "unsupported_format", message: "只返回 WAV" },
      });
      return;
    }
    response.writeHead(200, {
      "Content-Type": "audio/wav",
      "Content-Length": WAV.length,
      "Access-Control-Allow-Origin": "*",
    });
    response.end(WAV);
    return;
  }

  if (request.method === "GET" && url.pathname === "/__state") {
    sendJson(response, 200, state);
    return;
  }

  if (request.method === "POST" && url.pathname === "/__control") {
    const raw = await readBody(request);
    const patch = JSON.parse(raw);
    if (typeof patch.pauseSpeech === "boolean") state.pauseSpeech = patch.pauseSpeech;
    if (typeof patch.speechDelayMs === "number" && patch.speechDelayMs >= 0) {
      state.speechDelayMs = patch.speechDelayMs;
    }
    sendJson(response, 200, state);
    return;
  }

  if (request.method === "POST" && url.pathname === "/__reset") {
    state.voiceRequests = 0;
    state.speechRequests = 0;
    state.speechRequestsStarted = 0;
    state.lastSpeechBody = undefined;
    state.speechInputs = [];
    state.pauseSpeech = false;
    state.speechDelayMs = 0;
    sendJson(response, 200, { ok: true });
    return;
  }

  sendJson(response, 404, { error: { code: "not_found", message: "未知路径" } });
});

server.listen(Number(process.env.MOCK_TTS_PORT ?? 0), HOST, () => {
  const address = server.address();
  if (!address || typeof address === "string") {
    console.error("mock TTS 启动失败：没有拿到端口");
    process.exit(1);
  }
  const baseUrl = `http://${HOST}:${address.port}/v1`;
  if (READY_FILE) {
    mkdirSync(dirname(READY_FILE), { recursive: true });
    writeFileSync(READY_FILE, baseUrl, "utf8");
  }
  // Playwright webServer 通过 stdout 判断就绪。
  console.log(`mock TTS listening at ${baseUrl}`);
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2_000).unref();
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
