import { defineConfig } from "wxt";

// API Profile 是适配器版本，不假装兼容所有 GPT-SoVITS 部署。
// 默认 host 只覆盖本机；其他服务地址在设置页按需授权。
export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  srcDir: "src",
  publicDir: "../public",
  outDir: ".output",
  manifest: {
    name: "GPT-SoVITS Reader",
    description: "提取网页正文，使用本地 GPT-SoVITS 分句朗读。",
    version: "0.1.0",
    default_locale: "zh_CN",
    permissions: ["storage", "activeTab", "scripting", "sidePanel", "offscreen", "contextMenus"],
    optional_host_permissions: ["http://*/*", "https://*/*"],
    action: {
      default_title: "朗读当前网页",
      default_popup: "popup.html",
    },
    side_panel: {
      default_path: "sidepanel.html",
    },
    options_page: "options.html",
    commands: {
      "toggle-playback": {
        suggested_key: { default: "Alt+Shift+P" },
        description: "播放或暂停朗读",
      },
      "stop-playback": {
        suggested_key: { default: "Alt+Shift+S" },
        description: "停止朗读",
      },
    },
  },
});
