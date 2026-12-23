# Tasks

## 1. 构建：识别与复制原文

- [x] 1.1 `readBook` 增加 `hasFullText`（书目录存在 `full_text.txt`），写入 manifest
- [x] 1.2 `copyNativeAssets` 顶层文件白名单增加 `full_text.txt`
- [x] 1.3 `PAGE_ROUTE_RE` 增加 `fulltext`，保证目录路由改写覆盖新页面
- [x] 1.4 构建期解析全文（`parseFullText`），输出 `dist/books/:slug/fulltext.json`（source / count / paragraphs）

## 2. 构建：生成原文页

- [x] 2.1 新增 `portal/src/pages/fulltext.html`（复用 summary 的顶栏、侧栏、面包屑容器）
- [x] 2.2 `hasFullText` 时生成 `/book/:slug/fulltext/index.html`，注入 `window.BOOK_SLUG`
- [x] 2.3 原文页样式：栏宽与系统总结一致（不额外收窄），段落排版同源，窄屏单栏

## 3. 前端：原文渲染

- [x] 3.1 新增 `portal/src/scripts/fulltext.js`：fetch `/books/:slug/fulltext.json`
- [x] 3.2 直接使用构建期抽好的 `source` 作「原文来源」注脚，运行时不再解析 `====` / `SOURCE:`
- [x] 3.3 用 `textContent` 逐段渲染 `paragraphs`，不把原文字符当 HTML
- [x] 3.4 面包屑、返回书页、系统总结互跳（`hasSystematicSummary` 时）；加载失败显示错误 + 返回链接

## 4. 入口接线

- [x] 4.1 `book.js` hero 主按钮右侧增加 `btn-ghost`「📜 原文阅读」，仅 `hasFullText` 时渲染
- [x] 4.2 `summary.js` 面包屑与侧栏增加「原文阅读」链接（`hasFullText` 时）

## 5. 验证

- [x] 5.1 全量构建通过，三本书均生成 `/book/:slug/fulltext/`
- [x] 5.2 `fulltext.json` 段数与原文 `\x01` 段界一致（`he-managing-up-why` 245 段），页面无控制字符
- [x] 5.3 书本页 / 系统总结页互跳可用；无 txt 的书不出现入口
- [x] 5.4 390px 与 320px 无横向溢出；既有路由（书页、阅读、总结、自检）回归正常
