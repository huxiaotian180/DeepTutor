# Tasks

## 1. 构建期锚点（`portal/build.mjs`）

- [x] 1.1 `buildReviewCards` 按书读取 `units/<id>.md`，通过 `unitMd` 传入 `buildUnitCards`
- [x] 1.2 新增 `stripMdForMatch()`：去代码块、图片、链接语法、标题/强调/列表符，折叠空白
- [x] 1.3 新增 `pickLocate()`：boundary/probe 取判断句（失败退回主语），cloze 取被挖空的整句（失败退回术语）
- [x] 1.4 `push()` 接收 `locate`，写入卡片字段并在 `readHref` 追加 `@q`
- [x] 1.5 boundary / probe / cloze 三类传入锚点；recall / apply 不传

## 2. 阅读页（`portal/src/scripts/read.js`）

- [x] 2.1 `parseHash()` 支持 `@q`，`@q` 优先于 `@p`
- [x] 2.2 `showUnit` 写回 hash 时保留 `@q`
- [x] 2.3 新增 `locateSnippet(root, snippet)`：去空白缓冲匹配、逐文本节点包 `<mark>`、居中滚动、1.8s 闪退
- [x] 2.4 渲染完成后执行定位；匹配失败 `toast` 并停在顶部
- [x] 2.5 `init` 与 `hashchange` 传递 `q`

## 3. 样式（`portal/src/styles/reader.css`）

- [x] 3.1 `.locate-hit` 高亮与 `is-flash` 动画，兼容 `prefers-reduced-motion`
- [x] 3.2 暗色模式对比度

## 4. 构建与验证

- [x] 4.1 `cd portal && npm run build` 成功，告警与改动前一致
- [x] 4.2 覆盖：boundary 165/165、cloze 102/102、probe 163/164；recall / apply 均为 0；`locate` 与 `@q` 一一对应，错配 0
- [x] 4.3 抽样校验：全部 `locate` 片段均存在于对应 `units/<id>.md`（剥离 Markdown 后），0 失败
- [x] 4.4 浏览器验证：`#u01@q…` 深链滚动到目标句并出现 1 个 `mark.locate-hit`（PASS）；伪造片段时 toast 提示、停在单元顶部、无高亮（PASS）
- [x] 4.5 `node scripts/check-review-ids.mjs`：727 张卡连续两次构建 id 完全一致
