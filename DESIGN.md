# 前端设计准则 (Design Guidelines)

本项目是一个 Chrome 扩展小工具（Manifest V3）。单一 HTML 入口 `index.html`
同时承载两种形态：

- **弹出模式 (popup)**：点击工具栏图标，宽度约 420px 的浮层。
- **整页模式 (page / full page)**：独立标签页，URL 参数 `?mode=fullpage`，
  由 `app.js` 在启动时给 `body` 加 `.page-mode` 类。

所有样式集中在 `styles.css`（不要用内联 style 写布局/视觉）。

---

## 1. 设计语言：墨色 + 青绿（Ink & Teal）

工程师美学方向，**刻意规避**紫色渐变等"AI 套路"观感。

### 色彩变量（`styles.css` 顶部 `:root`）
- 墨色背景层级：`--ink-900`(侧栏深底) / `--ink-800`(描边)
- 纸面层级：`--paper`(输入/卡片底) / `--paper-2`(只读/次级底)
- 主色：`--teal:#0d9488`（青绿），强调、激活、焦点环
- 文本：`--text`(主) / `--text-2`(次级/占位)
- 线条：`--line` / `--line-2`
- 圆角：`--r-sm`(9px，输入框/面板内元素) / `--r-md`(12px，面板)
- 阴影：`--sh-1` / `--sh-2`

### 字体
- 界面文字：`--sans`（系统无衬线栈）
- 代码/数值/输入：`:root` 内 `--mono`（等宽栈）
- 字号：正文 12.5–13px，标签 12px，整页时钟可放大（40px）

---

## 2. 布局规则（必须遵守）

### 弹出模式
- `.app` 宽度约 420px（不要随意改宽，会破坏 popup 体验）。
- 结构：`.bar`（顶部标题+模式开关）→ `.tabs`（横向 Tab）→ `.canvas`（内容区，`flex:1; overflow-y:auto`）。

### 整页模式（`body.page-mode`）
- **左侧导航 `.rail`**：正常 flex 列，`width:232px; height:100vh; overflow-y:auto`，
  贴紧左侧（**不要**用 `position:sticky` 脱离文档流 + 独立居中）。
- **右侧内容 `.canvas`**：**不要** `max-width` 居中！用 `padding:28px 34px; height:100vh; overflow-y:auto`
  铺满侧栏右侧全部空间，消除"与左侧导航之间的大片空白"。
- `.tab-content.active` 用 grid 自适应多列：
  `repeat(auto-fill, minmax(360px, 1fr))`，随宽度排 2/3/4 列铺满。
- 单面板页（JSON、密码）用 `:has(.panel:only-child)` 在 ≥1200px 时排两列，避免超宽屏过度拉伸。
- `.bar` 与 `.tabs` 在整页模式 `display:none`（导航交给 `.rail` 的 `.nav-btn`）。

### 表单元素
- 统一节奏 **10px**：`.row` / `.actions` / `textarea` 均 `margin-bottom:10px`。
- **复选框 `.check` 用 `margin-bottom`，不要用 `padding`**（否则行距与段落节奏不一致，导致"行间隔不统一"）。
- 输入/输出框：圆角 `--r-sm`、内边距 `10px 12px`、`line-height:1.6`、`tab-size:2`。
- **只读输出框** `textarea[readonly]`：左侧加 2px 青绿提示条 `border-left`，
  并加 `wrap="off"`（HTML 属性）保留 JSON/JWT 缩进、可横向滚动（开发者工具惯例）。
- 标签 `.opt-label` 加 `white-space:nowrap; flex-shrink:0`，防止中文被挤压成竖向。

### 图标
- 导航图标 `.nav-ico` 使用 **inline SVG（Feather 风格，stroke=currentColor）**，
  不要用混搭的 Unicode 字符（`◷`/`⌗`/`{ }`/`⚿` 字形大小不一致、`◷` 偏小）。
- `.nav-ico` 固定 `22px` 容器，内部 SVG `18px` 撑满，`stroke-width:1.9`，
  `stroke-linecap/linejoin:round`，`fill:none`。

---

## 3. 组件规范

- **面板 `.panel`**：`--r-md` 圆角 + `--sh-1` 阴影；`.panel-head`（标题区）与
  `.panel-body`（内容区）分离。
- **按钮 `.btn`**：主操作青绿填充；`.btn.ghost` 次级（描边/浅底）；`.btn.copy` 复制按钮。
- **状态提示 `.status` / `.json-status`**：`margin-top:6px`（贴近输出框的关联提示），
  成功用 `.success`、失败用 `.error`（红色保持写死 `#e74c3c`，功能不变原则）。
- **Toast**：切换模式等全局反馈用 `showToast()`，不要另写 alert。

---

## 4. 行为 / 逻辑约束

### 显示模式切换（`app.js` + `background.js`）
- 偏好存 `chrome.storage.local` 的 `DISPLAY_KEY`（`'displayMode'`，值 `'popup'` / `'page'`）。
- `app.js` 启动时：`URLSearchParams` 读 `mode=fullpage` → 给 `body` 加 `.page-mode`。
- `background.js`：`storage.onChanged` 动态 `action.setPopup`（`''`=page，`'index.html'`=popup）；
  `action.onClicked` 当为 page 模式时 `chrome.tabs.create` 打开整页。
- **切换必须即时反馈，不依赖"下次点击"**：
  - 弹窗内切整页 → 立即 `tabs.create` 打开整页 + `window.close()` 关弹窗。
  - 整页内切回弹窗 → `tabs.remove` 关整页（Chrome 限制：popup 无法从标签页内弹出）。
  - 两个 `.display-toggle` 开关（弹窗顶部 + 整页侧栏）需双向同步 `checked` 与文案。

### i18n
- 文案全部走 `_locales/{lang}/messages.json`，HTML 用 `__MSG_key__`，
  JS 用 `chrome.i18n.getMessage`（封装为 `_()`）。
- 新增可见文案必须同步中英文两个 messages.json，否则扩展内显示原始占位符。
- `app.js` 的 `localizeHtml()` 需处理 `<title>` 里的 `__MSG_appTitle__`。

### 代码改动原则
- **功能逻辑（app.js / background.js）尽量不动**，只兼容新的 DOM class 钩子。
- 重写 HTML/CSS 时，必须保留 app.js 依赖的 class：
  `.display-toggle`、`.tab-btn`、`.nav-btn`、`.panel`、`.panel-body`、
  `.json-status`、`.encode-tab-btn`、`.btn-copy`、`.jwt-section*`、`.jwt-section-title`、`.jwt-section-content`。
- 修改 `manifest.json` 后需在 `chrome://extensions` 重新加载扩展。

---

## 5. 自检清单（提交前过一遍）
- [ ] 弹出模式 420px 宽度未被破坏
- [ ] 整页模式右侧铺满、与左侧导航无空白
- [ ] 所有可见文案有中英文 key（无 `__MSG_xxx__` 原始串）
- [ ] 导航图标均为 inline SVG 且大小一致
- [ ] 密码等面板行距统一为 10px（`.check` 用 margin 非 padding）
- [ ] 输出文本框带 `wrap="off"` + 左侧青绿提示条
- [ ] 切换两种模式均为即时反馈
