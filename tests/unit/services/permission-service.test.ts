import { describe, expect, it } from "vitest";
import { parseBaseUrl } from "@/services/permission-service";

describe("服务地址校验", () => {
  it("允许 http/https 并归一化结尾斜杠", () => {
    expect(parseBaseUrl("http://127.0.0.1:9881/v1/")).toBe("http://127.0.0.1:9881/v1");
    expect(parseBaseUrl("https://example.com/api")).toBe("https://example.com/api");
  });

  it("拒绝非 http(s) 协议", () => {
    expect(() => parseBaseUrl("ftp://example.com")).toThrow(/HTTP/);
  });

  it("拒绝内嵌账号密码", () => {
    const url = "http://user:" + "secret" + "@example.com/v1";
    expect(() => parseBaseUrl(url)).toThrow(/账号密码/);
  });
});
