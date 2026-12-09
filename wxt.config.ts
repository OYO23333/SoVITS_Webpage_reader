import { defineConfig } from "wxt";

// API Profile 是适配器版本，不假装兼容所有 GPT-SoVITS 部署。
// 默认 host 只覆盖本机；其他服务地址在设置页按需授权。
export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  srcDir: "src",
  publicDir: "../public",
  outDir: ".output",
  // 开发版与生产版必须写入不同目录：pnpm build 不应覆盖 Chrome 正在加载的开发版。
  // 默认模板不含 {{modeSuffix}}，两者都会落到 chrome-mv3。
  outDirTemplate: "{{browser}}-mv{{manifestVersion}}{{modeSuffix}}",
  dev: {
    server: {
      // 端口写进 background.js 与开发版 CSP，固定后端口被占会直接报错而不是静默漂移。
      port: 3000,
    },
  },
  manifest: {
    name: "GPT-SoVITS Reader",
    description: "提取网页正文，使用本地 GPT-SoVITS 分句朗读。",
    // Offscreen 本身自 Chrome 109 提供，存在性探测改用 chrome.runtime.getContexts()（116+），
    // 不再依赖 Chrome 150 才有的 chrome.offscreen.hasDocument()。下限取 119：
    // 安装阶段就拒绝更旧的浏览器，而不是装完在播放/试听时抛 TypeError。
    minimum_chrome_version: "119",
    // 版本号唯一来源是 package.json；WXT 会回退到 pkg.version。
    // 不要在这里再写死 version，否则发布时会出现 manifest 与 package 漂移。
    default_locale: "zh_CN",
    icons: {
      16: "icons/icon-16.png",
      48: "icons/icon-48.png",
      128: "icons/icon-128.png",
    },
    permissions: ["storage", "activeTab", "scripting", "offscreen"],
    optional_host_permissions: ["http://*/*", "https://*/*"],
    action: {
      default_title: "朗读当前网页",
      default_popup: "popup.html",
      default_icon: {
        16: "icons/icon-16.png",
        48: "icons/icon-48.png",
        128: "icons/icon-128.png",
      },
    },
    commands: {
      "toggle-playback": {
        suggested_key: { default: "Alt+Shift+P" },
        description: "播放或暂停朗读",
      },
      "stop-playback": {
        suggested_key: { default: "Alt+Shift+S" },
        description: "终止朗读并停止后文合成",
      },
    },
  },
});
