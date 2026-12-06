// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import OptionsPanel from "@/components/provider/OptionsPanel";
import { DEFAULT_PRESET, DEFAULT_PROVIDER, DEFAULT_SETTINGS } from "@/types/settings";
import { sendMessage } from "@/messaging/client";

vi.mock("@/messaging/client", () => ({ sendMessage: vi.fn() }));

const sendMessageMock = vi.mocked(sendMessage);

describe("浮层内嵌声音设置", () => {
  beforeEach(() => {
    vi.stubGlobal("chrome", {
      runtime: { onMessage: { addListener: vi.fn(), removeListener: vi.fn() } },
      permissions: {
        contains: vi.fn(() => Promise.resolve(true)),
        request: vi.fn(() => Promise.resolve(true)),
      },
    });
    sendMessageMock.mockImplementation(async (type: string) => {
      if (type === "config/get") {
        return {
          provider: { ...DEFAULT_PROVIDER },
          preset: { ...DEFAULT_PRESET, voiceId: "run_v1", voiceName: "运行角色" },
        };
      }
      if (type === "config/voices") return [{ id: "run_v1", name: "运行角色" }];
      if (type === "cache/usage") return { bytes: 0, limitBytes: 1024 };
      if (type === "settings/get") return { ...DEFAULT_SETTINGS };
      return undefined;
    });
  });

  afterEach(() => {
    cleanup();
    sendMessageMock.mockReset();
    vi.unstubAllGlobals();
  });

  it("只读显示服务与角色，保存和试听禁用，并可打开完整设置", async () => {
    const user = userEvent.setup();
    const { container } = render(<OptionsPanel embedded />);
    const view = within(container);

    await waitFor(() =>
      expect(view.getByLabelText("服务地址")).toHaveValue("http://127.0.0.1:9881/v1"),
    );
    expect(view.getByLabelText("角色")).toHaveValue("run_v1");
    expect(view.getByRole("option", { name: "运行角色（run_v1）" })).toBeInTheDocument();
    expect(view.getByRole("button", { name: "保存配置" })).toBeDisabled();
    expect(view.getByRole("button", { name: "连接测试与试听" })).toBeDisabled();

    await user.click(view.getByRole("button", { name: "打开完整设置" }));
    expect(sendMessageMock).toHaveBeenCalledWith("options/open", undefined);
  });
});
