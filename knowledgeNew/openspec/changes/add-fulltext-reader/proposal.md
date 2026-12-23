# Proposal: add-fulltext-reader

## Why

书本页与系统总结页都只有二次加工后的内容，读者无法核对讲稿原文。`full_text.txt` 已经在每本书目录里（`he-managing-up-why` 104K、`he-management-goal-oriented` 120K、`he-management-operating-vs-management-goals` 80K），但构建时被 `LEARNKB_EXCLUDE` 排除，dist 里没有文件、门户也无路由可达。

## What Changes

- 构建识别 `hasFullText`（书目录存在 `full_text.txt`），写入 manifest 并复制到 `dist/books/:slug/full_text.txt`；构建期把原文切成自然段写成 `fulltext.json`；为每本有原文的书生成 `/book/:slug/fulltext/index.html`，页面路由改写支持 `fulltext`。
- 新增原文阅读页：面包屑、返回书页、与系统总结互跳；正文按 `\x01` 段界还原自然段，开头 `SOURCE:` 块作为溯源注脚。
- 书本页 hero 入口增加次按钮「原文阅读」（`btn-ghost`），仅在 `hasFullText` 时渲染；系统总结页面包屑与侧栏增加互跳链接。

## Impact

- 代码：`portal/build.mjs`、`portal/src/scripts/book.js`、`portal/src/scripts/summary.js`，新增 `portal/src/pages/fulltext.html`、`portal/src/scripts/fulltext.js`、原文页样式。
- 产物：dist 增加 3 个原文页 + 3 份 txt + 3 份切段 JSON（约 400K），不改变既有路由与数据文件。
- 行为：无 `full_text.txt` 的书不生成页面、不显示入口，现有页面不受影响。
