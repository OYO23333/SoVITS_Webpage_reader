import { describe, expect, it } from "vitest";
import { toErrorSummary } from "@/utils/errors";

describe("日志错误摘要", () => {
  it("折叠换行并截断长正文，不把完整文章写进日志", () => {
    const summary = toErrorSummary(new Error(`${"正文".repeat(400)}\n第二行`));
    expect(summary.length).toBe(300);
    expect(summary).not.toContain("\n");
  });

  it("脱敏 bearer、token、密码和 api key", () => {
    const summary = toErrorSummary(
      new Error(
        "Authorization: Bearer abc.def.ghi token=secret-token password=p@ss api_key: sk-live-123",
      ),
    );
    expect(summary).not.toContain("abc.def.ghi");
    expect(summary).not.toContain("secret-token");
    expect(summary).not.toContain("p@ss");
    expect(summary).toContain("token=[REDACTED]");
    expect(summary).not.toContain("sk-live-123");
    expect(summary).toContain("[REDACTED]");
  });
});
