// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { FloatingReadingPanel } from "@/components/floating/FloatingReadingPanel";

vi.mock("@/messaging/client", () => ({ sendMessage: vi.fn(() => Promise.resolve({})) }));
vi.mock("@/components/provider/OptionsPanel", () => ({
  default: () => <div>设置内容</div>,
}));

describe("悬浮朗读控件", () => {
  beforeEach(() => {
    vi.stubGlobal("chrome", {
      runtime: { onMessage: { addListener: vi.fn(), removeListener: vi.fn() } },
    });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("点击主图标打开面板，在面板内切换到声音设置", () => {
    const { container } = render(<FloatingReadingPanel />);
    const view = within(container);
    expect(view.queryByRole("region", { name: "阅读器面板" })).toBeNull();
    fireEvent.click(view.getByRole("button", { name: "打开阅读器" }));
    expect(view.getByRole("heading", { name: "当前网页" })).toBeInTheDocument();
    expect(view.queryByRole("button", { name: "声音设置" })).toBeNull();
    expect(view.queryByRole("button", { name: "朗读控制" })).toBeNull();
    fireEvent.click(view.getByRole("tab", { name: "声音" }));
    expect(view.getByText("设置内容")).toBeInTheDocument();
  });

  it("默认使用右下角定位，拖动后限制在视口内", () => {
    const { container } = render(<FloatingReadingPanel />);
    const view = within(container);
    const root = container.firstElementChild as HTMLElement;
    const icon = view.getByRole("button", { name: "打开阅读器" });
    expect(root.style.left).toBe("");
    expect(root.style.top).toBe("");
    expect(root.classList.contains("reader-floating--moved")).toBe(false);

    Object.defineProperty(icon, "setPointerCapture", { value: vi.fn() });
    root.getBoundingClientRect = () =>
      ({
        left: 100,
        top: 100,
        right: 158,
        bottom: 158,
        width: 58,
        height: 58,
        x: 100,
        y: 100,
        toJSON: () => ({}),
      }) as DOMRect;
    fireEvent(
      icon,
      new MouseEvent("pointerdown", { bubbles: true, button: 0, clientX: 120, clientY: 120 }),
    );
    fireEvent(
      icon,
      new MouseEvent("pointermove", { bubbles: true, clientX: -1000, clientY: -1000 }),
    );
    expect(root.style.left).toBe("10px");
    expect(root.style.top).toBe("10px");
    expect(root.classList.contains("reader-floating--moved")).toBe(true);
  });

  it("拖到视口右上角后展开，面板仍被夹在视口内", () => {
    const { container } = render(<FloatingReadingPanel />);
    const view = within(container);
    const root = container.firstElementChild as HTMLElement;
    const icon = view.getByRole("button", { name: "打开阅读器" });
    Object.defineProperty(icon, "setPointerCapture", { value: vi.fn() });
    root.getBoundingClientRect = () =>
      ({
        left: 100,
        top: 100,
        right: 158,
        bottom: 158,
        width: 58,
        height: 58,
        x: 100,
        y: 100,
        toJSON: () => ({}),
      }) as DOMRect;
    fireEvent(
      icon,
      new MouseEvent("pointerdown", { bubbles: true, button: 0, clientX: 120, clientY: 120 }),
    );
    fireEvent(
      icon,
      new MouseEvent("pointermove", { bubbles: true, clientX: 5000, clientY: -1000 }),
    );
    fireEvent(icon, new MouseEvent("pointerup", { bubbles: true, clientX: 5000, clientY: -1000 }));
    // 第一次 click 被拖拽标记消费，第二次才真正展开。
    fireEvent.click(icon);
    fireEvent.click(icon);

    const panel = view.getByRole("region", { name: "阅读器面板" });
    expect(panel.style.left).toBe("624px");
    expect(panel.style.top).toBe("86px");
    expect(panel.style.maxHeight).toBe("650px");
  });

  it("拖动后不会因为 click 事件而额外打开面板", () => {
    const { container } = render(<FloatingReadingPanel />);
    const view = within(container);
    const icon = view.getByRole("button", { name: "打开阅读器" });
    Object.defineProperty(icon, "setPointerCapture", { value: vi.fn() });
    const root = container.firstElementChild as HTMLElement;
    root.getBoundingClientRect = () =>
      ({
        left: 100,
        top: 100,
        right: 158,
        bottom: 158,
        width: 58,
        height: 58,
        x: 100,
        y: 100,
        toJSON: () => ({}),
      }) as DOMRect;
    // jsdom 没有 PointerEvent 构造器；用带坐标的 MouseEvent 触发同名 pointer 事件。
    fireEvent(
      icon,
      new MouseEvent("pointerdown", { bubbles: true, button: 0, clientX: 120, clientY: 120 }),
    );
    fireEvent(icon, new MouseEvent("pointermove", { bubbles: true, clientX: 180, clientY: 180 }));
    fireEvent(icon, new MouseEvent("pointerup", { bubbles: true, clientX: 180, clientY: 180 }));
    fireEvent.click(icon);
    expect(view.queryByText("当前网页")).toBeNull();
  });

  it("隐藏浮层后不再渲染入口", async () => {
    const { container } = render(<FloatingReadingPanel />);
    const view = within(container);
    fireEvent.click(view.getByRole("button", { name: "打开阅读器" }));
    fireEvent.click(view.getByRole("button", { name: "隐藏" }));
    await waitFor(() => expect(container.querySelector('[aria-label="打开阅读器"]')).toBeNull());
  });

  it("隐藏后可以通过统一可见性事件恢复", async () => {
    const { container } = render(<FloatingReadingPanel />);
    const view = within(container);
    fireEvent.click(view.getByRole("button", { name: "打开阅读器" }));
    fireEvent.click(view.getByRole("button", { name: "隐藏" }));
    await waitFor(() => expect(container.querySelector('[aria-label="打开阅读器"]')).toBeNull());
    const host = document.createElement("div");
    host.id = "gpt-sovits-reader-overlay";
    document.body.append(host);
    document.dispatchEvent(new CustomEvent("reader:visibility", { detail: true }));
    await waitFor(() =>
      expect(view.getByRole("button", { name: "打开阅读器" })).toBeInTheDocument(),
    );
  });
});
