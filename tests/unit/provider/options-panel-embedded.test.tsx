// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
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
    expect(sendMessageMock).toHaveBeenCalledWith("workbench/open", { tab: "settings" });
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

  it("超时按秒编辑，Fabric 不支持的合成字段保持禁用", async () => {
    const { container } = render(<OptionsPanel />);
    const view = within(container);
    await waitFor(() => expect(view.getByLabelText("请求超时（秒）")).toHaveValue(180));
    expect(view.getByLabelText("语速（0.5–2.0）")).toBeEnabled();
    for (const label of [
      "辅助参考音频路径（每行一个，可选）",
      "正文文本语言",
      "参考文本语言",
      "切分方式",
      "top_k（1–100）",
      "top_p（0–1）",
      "temperature（0–2）",
      "重复惩罚（1–2）",
      "采样步数（4–64）",
      "随机种子（-1 为随机）",
      "分段间隔（0–1 秒）",
      "启用音频超采样",
    ]) {
      expect(view.getByLabelText(label)).toBeDisabled();
    }
    fireEvent.change(view.getByLabelText("请求超时（秒）"), { target: { value: "30" } });
    expect(view.getByLabelText("请求超时（秒）")).toHaveValue(30);
  });

  it("切到 api_v2 时显示实验性提示，默认仍是 Fabric", async () => {
    const user = userEvent.setup();
    const { container } = render(<OptionsPanel />);
    const view = within(container);
    await waitFor(() =>
      expect(view.getByLabelText("接口类型")).toHaveValue("gpt-sovits-fabric-v1"),
    );
    // 选项文字里始终含“实验性”，所以按提示段落本身的 role 判断是否渲染。
    expect(view.queryByRole("status")).toBeNull();

    await user.selectOptions(view.getByLabelText("接口类型"), "gpt-sovits-api-v2");
    expect(view.getByRole("status")).toHaveTextContent(
      "尚未在真实 GPT-SoVITS 部署上完成 WAV 真机验证",
    );
    expect(view.getByLabelText("服务地址")).toHaveValue("http://127.0.0.1:9880");
  });

  it("保存后从 config/get 回填服务端保存的预设", async () => {
    const user = userEvent.setup();
    const submitted: Array<{ preset: { revision: number } }> = [];
    let configGetCount = 0;
    sendMessageMock.mockImplementation(async (type, payload) => {
      if (type === "config/get") {
        configGetCount += 1;
        return {
          provider: { ...DEFAULT_PROVIDER },
          preset:
            configGetCount === 1
              ? { ...DEFAULT_PRESET, voiceId: "run_v1", voiceName: "运行角色", revision: 3 }
              : { ...DEFAULT_PRESET, voiceId: "run_v1", voiceName: "已保存角色", revision: 17 },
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
        submitted.push(payload as unknown as { preset: { revision: number } });
        return undefined;
      }
      return undefined;
    });

    const { container } = render(<OptionsPanel />);
    const view = within(container);
    await waitFor(() => expect(view.getByLabelText("角色")).toHaveValue("run_v1"));

    await user.click(view.getByRole("button", { name: "保存配置" }));
    await waitFor(() => expect(submitted).toHaveLength(1));
    await waitFor(() => expect(configGetCount).toBe(2));

    await user.selectOptions(view.getByLabelText("角色"), "run_v2");
    await user.click(view.getByRole("button", { name: "保存配置" }));
    await waitFor(() => expect(submitted).toHaveLength(2));
    expect(submitted[1]?.preset.revision).toBe(17);
  });
});
