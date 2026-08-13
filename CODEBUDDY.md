# CODEBUDDY.md This file provides guidance to CodeBuddy when working with code in this repository.

这是一个 Chrome 扩展（Manifest V3）小工具集合，包含时间转换、Base64/URL 编解码、JSON 校验格式化、JWT 解析、随机密码生成等工具。

## 常用命令

- **加载/调试扩展**：无构建步骤。在 `chrome://extensions` 开启"开发者模式" → "加载已解压的扩展程序" → 选择本目录。修改 `manifest.json` 或任何文件后需点击"重新加载"。
- **预览整页模式**：直接在浏览器打开 `index.html?mode=fullpage`。注意：直接 `file://` 打开时 `__MSG_*` 文案不会被替换（i18n 仅在扩展环境生效），显示为原始占位符属正常。
- **生成图标**：`node generate-icons.js`（由源图生成 `icons/` 下的 PNG）。
- **本地静态预览**（无 i18n）：`python -m http.server` 后访问对应端口，仅用于看布局/样式，文案显示为 `__MSG_xxx__`。

无测试框架、无 lint 配置、无打包流程。所有代码为原生 JS/CSS/HTML，无需依赖安装。

## 架构总览

单一 HTML 入口 `index.html` 同时服务两种运行形态，由 URL 参数和 body class 区分：

- **弹出模式 (popup)**：点击工具栏图标，加载 `manifest.json` 中 `action.default_popup: index.html`，宽度约 420px 的浮层。
- **整页模式 (page / full page)**：当用户切换为整页时，由 `background.js` 清空 popup（`setPopup('')`），并在点击图标时用 `chrome.tabs.create` 打开 `index.html?mode=fullpage`。`app.js` 启动时读取 `mode=fullpage` 给 `body` 加 `.page-mode` 类。`styles.css` 用 `body.page-mode` 切换为侧栏 + 铺满内容区的布局。

### 文件职责

- **`index.html`**：唯一 DOM 结构来源。包含顶部 `.bar`（模式开关）、`.tabs`（popup 横向导航）、`.rail`（整页左侧 SVG 导航）、`.canvas`（各 `.tab-content` 面板）。所有可见文案用 `__MSG_key__`，由浏览器 i18n 自动替换。注意保留 `app.js` 依赖的 class 钩子（见 DESIGN.md）。
- **`app.js`**：全部交互逻辑（IIFE）。关键部分：
  - 启动时 `applyDisplayModeClass()` 读 URL 参数决定 page-mode。
  - `localizeHtml()` 替换 `__MSG_*`，含 `<title>` 的 `__MSG_appTitle__`。
  - 显示模式切换：监听 `.display-toggle input`，写 `chrome.storage.local`，并即时反馈（弹窗内切整页立即 `tabs.create`+`window.close`；整页内切回弹窗 `tabs.remove` 关当前页）。
  - 各工具逻辑（JSON format/validate/minify、Base64、URL、JWT 解析、密码生成）绑定到对应 id。
  - i18n 封装 `_()`、Toast `showToast()`。
  - **改动原则**：功能逻辑尽量不动，只兼容/新增 DOM 钩子。
- **`background.js`**：Manifest V3 service worker。监听 `chrome.storage.onChanged` 动态 `action.setPopup('')` 或 `index.html`；`action.onClicked` 在 page 模式下打开整页标签页。
- **`styles.css`**：全部样式，用 `:root` 设计变量（墨色 + 青绿工程师美学，见 DESIGN.md）。popup 与整页布局靠 `body.page-mode` 区分。
- **`_locales/zh_CN/messages.json` + `_locales/en/messages.json`**：同步的 i18n 文案。新增可见文案须双文件都有 key，否则显示原始占位符。
- **`generate-icons.js`**：图标生成脚本（开发期使用，运行时不参与）。

### 关键数据流

用户拨动模式开关 → `app.js` 写 `storage.displayMode` → `background.js` 监听变化并 `setPopup` → 下次点图标按新模式打开。当前页面内的切换由 `app.js` 直接 `tabs.create` / `tabs.remove` 即时完成（不依赖下次点击）。

### 设计约束

`DESIGN.md` 为本项目前端设计准则（墨色+青绿、10px 统一间距、inline SVG 导航图标、输出框 `wrap="off"` 等），改动 UI 时须遵循。

### 提示

- Chrome 扩展内 i18n 占位符仅在扩展加载后生效；直接打开 HTML 文件无法预览中文文案。
- 修改 `manifest.json` 后必须重新加载扩展。
- `app.js` 中 JWT 错误红色写死 `#e74c3c`（功能不变原则，勿随意"美化"破坏行为）。
