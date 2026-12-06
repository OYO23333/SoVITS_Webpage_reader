// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import OptionsPanel from "@/components/provider/OptionsPanel";
import { DEFAULT_PRESET, DEFAULT_PROVIDER, DEFAULT_SETTINGS } from "@/types/settings";
import type { VoicePreset } from "@/types/provider";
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

  it("同源但路径从 /v1 改为 /v2 时清空旧角色", async () => {
    const user = userEvent.setup();
    const { container } = render(<OptionsPanel />);
    const view = within(container);
    await waitFor(() =>
      expect(view.getByLabelText("服务地址")).toHaveValue("http://127.0.0.1:9881/v1"),
    );
    await user.click(view.getByRole("button", { name: "读取角色" }));
    await waitFor(() => expect(view.getByLabelText("角色")).toHaveValue("run_v1"));

    const address = view.getByLabelText("服务地址");
    await user.clear(address);
    await user.type(address, "http://127.0.0.1:9881/v2");

    expect(view.getByLabelText("角色")).toHaveValue("");
    expect(view.queryByRole("option", { name: "运行角色（run_v1）" })).toBeNull();
  });

  it("保存时只在实际修改合成参数后递增 revision", async () => {
    const user = userEvent.setup();
    const saved: VoicePreset[] = [];
    sendMessageMock.mockImplementation(async (type, payload) => {
      if (type === "config/get") {
        return {
          provider: { ...DEFAULT_PROVIDER },
          preset: { ...DEFAULT_PRESET, voiceId: "run_v1", voiceName: "运行角色", revision: 3 },
        };
      }
      if (type === "config/voices") {
        return [
          { id: "run_v1", name: "运行角色" },
          { id: "run_v2", name: "角色二" },
        ];
      }
      if (type === "cache/usage") return { bytes: 0, limitBytes: 1024 };
      if (type === "settings/get") return { ...DEFAULT_SETTINGS };
      if (type === "config/save") {
        saved.push((payload as unknown as { preset: VoicePreset }).preset);
        return undefined;
      }
      return undefined;
    });

    const { container } = render(<OptionsPanel />);
    const view = within(container);
    await waitFor(() => expect(view.getByLabelText("角色")).toHaveValue("run_v1"));

    await user.click(view.getByRole("button", { name: "保存配置" }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]?.revision).toBe(3);

    await user.selectOptions(view.getByLabelText("角色"), "run_v2");
    await user.click(view.getByRole("button", { name: "保存配置" }));
    await waitFor(() => expect(saved).toHaveLength(2));
    expect(saved[1]?.revision).toBe(4);
  });
});
