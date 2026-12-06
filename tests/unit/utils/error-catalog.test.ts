import { describe, expect, it } from "vitest";
import { AppError } from "@/utils/errors";
import { toUserMessage } from "@/utils/error-messages";
import { ERROR_MESSAGES, isProfileMatched } from "@/utils/error-catalog";

describe("错误码文案表", () => {
  it("登记过的错误码返回对应中文提示", () => {
    expect(toUserMessage(new AppError("TIMEOUT", "timeout"))).toBe(ERROR_MESSAGES.TIMEOUT);
    expect(toUserMessage(new AppError("HTTP_429", "429"))).toBe(ERROR_MESSAGES.HTTP_429);
    expect(toUserMessage(new AppError("UPSTREAM_no_reference", "x"))).toBe(
      ERROR_MESSAGES.UPSTREAM_no_reference,
    );
  });

  it("未登记的具体码走前缀模板，前缀也没命中时回落到原始消息", () => {
    expect(toUserMessage(new AppError("UPSTREAM_some_new_reason", "x"))).toBe(
      "Fabric 拒绝了本次合成（some_new_reason）。请检查角色、参考音频和文本。",
    );
    expect(toUserMessage(new AppError("HTTP_502", "bad gateway"))).toBe(
      "GPT-SoVITS 服务内部错误。请查看服务端日志后重试。",
    );
    expect(toUserMessage(new AppError("HTTP_418", "teapot"))).toBe(
      "请求被服务拒绝（HTTP_418）。请检查参考音频、语言和推理参数。",
    );
    expect(toUserMessage(new AppError("SOMETHING_ELSE", "原始消息"))).toBe("原始消息");
  });

  it("连接测试的接口类型判断与文案表共用同一份登记", () => {
    expect(isProfileMatched("UPSTREAM_busy")).toBe(true);
    expect(isProfileMatched("VOICE_NOT_FOUND")).toBe(true);
    expect(isProfileMatched("HTTP_404")).toBe(false);
    expect(isProfileMatched("HTTP_401")).toBe(false);
    expect(isProfileMatched("INVALID_AUDIO")).toBe(false);
    expect(isProfileMatched(undefined)).toBe(false);
    // 服务端 5xx 说明路由通了，接口类型是对的。
    expect(isProfileMatched("HTTP_500")).toBe(true);
  });

  it("非 AppError 仍按浏览器异常分类", () => {
    expect(toUserMessage(new DOMException("blocked", "NotAllowedError"))).toBe(
      "浏览器阻止了自动播放，请点击“继续”恢复朗读。",
    );
    expect(toUserMessage(new Error("No tab with id: 42"))).toBe(
      "目标标签页已关闭，请重新打开要朗读的网页。",
    );
  });
});
