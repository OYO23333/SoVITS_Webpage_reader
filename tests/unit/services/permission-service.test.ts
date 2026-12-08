import { describe, expect, it } from "vitest";
import { parseBaseUrl } from "@/services/permission-service";

describe("服务地址校验", () => {
  it("允许 http/https 并归一化结尾斜杠", () => {
    expect(parseBaseUrl("http://127.0.0.1:9881/v1/")).toBe("http://127.0.0.1:9881/v1");
    expect(parseBaseUrl("https://example.com/api")).toBe("https://example.com/api");
  });

  it("将大小写、默认端口和单个尾斜杠归一化为同一地址", () => {
    const canonical = parseBaseUrl("https://example.com/v1");
    expect(parseBaseUrl("HTTPS://EXAMPLE.COM:443/v1/")).toBe(canonical);
    expect(parseBaseUrl("http://EXAMPLE.COM:80/v1/")).toBe("http://example.com/v1");
  });

  it("移除所有尾斜杠及 query/hash", () => {
    expect(parseBaseUrl("https://example.com/v1///?debug=true#fragment")).toBe(
      "https://example.com/v1",
    );
  });

  it("拒绝非 http(s) 协议", () => {
    expect(() => parseBaseUrl("ftp://example.com")).toThrow(/HTTP/);
  });

  it("拒绝内嵌账号密码", () => {
    const url = "http://user:" + "secret" + "@example.com/v1";
    expect(() => parseBaseUrl(url)).toThrow(/账号密码/);
  });

  it("拒绝空值和非法 URL", () => {
    expect(() => parseBaseUrl("")).toThrow(/格式无效/);
    expect(() => parseBaseUrl("not a url")).toThrow(/格式无效/);
  });
});
