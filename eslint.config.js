import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    // .rewrite-normalize.cjs 是一次性改写脚本，不属于扩展源码，不参与 lint。
    ignores: [
      "node_modules",
      ".output",
      ".wxt",
      "coverage",
      "playwright-report",
      "test-results",
      "src/wxt.d.ts",
      ".rewrite-normalize.cjs",
      // pdfjs-dist 的 worker 是第三方压缩产物，由 scripts/copy-pdfjs-assets.mjs 复制。
      "public/pdfjs",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    },
  },
  {
    // 该文件的职责就是匹配控制字符、零宽字符和 NBSP，这两条规则在这里必然触发。
    files: ["src/core/segmentation/normalize.ts"],
    rules: {
      "no-control-regex": "off",
      "no-irregular-whitespace": "off",
    },
  },
  {
    // E2E mock 服务与打包/校验脚本是 Node 脚本，不是扩展运行时代码。
    files: ["tests/e2e/**/*.mjs", "scripts/**/*.mjs", "tests/e2e/**/*.ts", "playwright.config.ts"],
    languageOptions: {
      globals: {
        process: "readonly",
        console: "readonly",
        Buffer: "readonly",
        setTimeout: "readonly",
        URL: "readonly",
        fetch: "readonly",
      },
    },
  },
  {
    // 截图脚本里的 page.evaluate 回调在浏览器上下文执行，会用到 chrome/CSS/window 等全局对象。
    files: ["scripts/capture-screenshots.mjs"],
    languageOptions: {
      globals: {
        AbortSignal: "readonly",
        chrome: "readonly",
        crypto: "readonly",
        CSS: "readonly",
        window: "readonly",
        document: "readonly",
      },
    },
  },
  {
    // Playwright fixture 的 ({}, use) 是官方写法：deps 为空但 use 必须解构。
    files: ["tests/e2e/**/*.ts"],
    rules: {
      "no-empty-pattern": "off",
    },
  },
);
