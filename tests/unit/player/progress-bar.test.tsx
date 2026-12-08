// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ProgressBar } from "@/components/player/ProgressBar";

afterEach(cleanup);

function cursorRatio(container: HTMLElement): number {
  const left = container.querySelector(".progress__cursor")?.getAttribute("style") ?? "";
  const match = left.match(/\* ([\d.]+)\)/);
  return match ? Number(match[1]) : Number.NaN;
}

describe("合成与朗读双进度", () => {
  it("紫色填充表示合成进度，圆点停在当前句段中点", () => {
    const { container } = render(<ProgressBar current={1} total={4} synthesisReady={3} />);
    const progress = screen.getByRole("progressbar", { name: "合成进度" });
    expect(progress).toHaveAttribute("aria-valuenow", "3");
    expect(progress).toHaveAttribute("aria-valuemax", "4");
    expect(progress).toHaveAttribute("aria-valuetext", "已就绪 3 / 4 句，正在读第 2 句");
    expect(container.querySelector(".progress__synthesis")).toHaveStyle({ width: "75%" });
    // 第 2 句（index 1）段中点 = 1.5 / 4 = 0.375；末句段中点 = 0.875，不再是末句起点。
    expect(cursorRatio(container)).toBeCloseTo(0.375);
  });

  it("朗读完成后圆点走到轨道末端", () => {
    const { container } = render(
      <ProgressBar current={3} total={4} synthesisReady={4} readingCompleted />,
    );
    expect(cursorRatio(container)).toBe(1);
    expect(container.querySelector(".progress__synthesis")).toHaveStyle({ width: "100%" });
  });

  it("末句播放中圆点不到末端，但比上一版更靠后", () => {
    const { container } = render(<ProgressBar current={3} total={4} synthesisReady={4} />);
    expect(cursorRatio(container)).toBeCloseTo(0.875);
  });

  it("零句时不除零，越界计数被夹取", () => {
    const { container, rerender } = render(
      <ProgressBar current={0} total={0} synthesisReady={0} />,
    );
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
    expect(container.querySelector(".progress__cursor")).toBeNull();
    rerender(<ProgressBar current={-1} total={2} synthesisReady={8} />);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "2");
    expect(container.querySelector(".progress__synthesis")).toHaveStyle({ width: "100%" });
    // current=-1 时 (current+0.5)/total = -0.25 被夹到 0，圆点回到起点。
    expect(cursorRatio(container)).toBe(0);
  });
});
