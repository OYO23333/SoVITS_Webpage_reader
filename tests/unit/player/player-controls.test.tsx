// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PlayerControls } from "@/components/player/PlayerControls";
import { sendMessage } from "@/messaging/client";

vi.mock("@/messaging/client", () => ({ sendMessage: vi.fn(() => Promise.resolve({})) }));
const sendMessageMock = vi.mocked(sendMessage);

describe("播放控制按钮", () => {
  afterEach(() => {
    cleanup();
    sendMessageMock.mockClear();
  });

  it("loading 时显示暂停并发送 pause", () => {
    render(<PlayerControls status="loading" />);
    const button = screen.getByTestId("player-toggle");
    expect(button).toHaveTextContent("暂停");
    fireEvent.click(button);
    expect(sendMessageMock).toHaveBeenCalledWith("playback/control", { action: "pause" });
  });

  it("终止同时停止朗读和后文合成", () => {
    render(<PlayerControls status="playing" />);
    const button = screen.getByRole("button", { name: "终止" });
    expect(button).toHaveAttribute("title", "终止朗读并停止后文合成");
    fireEvent.click(button);
    expect(sendMessageMock).toHaveBeenCalledWith("playback/control", { action: "stop" });
  });

  it("paused 时显示继续并发送 resume", () => {
    render(<PlayerControls status="paused" />);
    const button = screen.getByTestId("player-toggle");
    expect(button).toHaveTextContent("继续");
    fireEvent.click(button);
    expect(sendMessageMock).toHaveBeenCalledWith("playback/control", { action: "resume" });
  });
});
