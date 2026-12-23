# Add Review Origin Locate

## Why

自检卡的「回到原文」现在只跳到单元顶部：`readHref = /book/<slug>/read/#u01`，`read.js` 仅执行 `showUnit('u01')`，既没有定位到具体句子，也没有高亮。证据抽屉虽然支持精确高亮，但依赖 `full_text.md`（PDF 分页原文），当前 4 本书都没有，构建产出 `Evidence: 0 books, 0 pages`，这条链路不可用。

阅读页实际渲染的是 `units/<id>.md`，按卡片内容与 md 逐条实测可定位率：

| 卡型 | 可在单元 md 中逐字定位 | 定位依据 |
|---|---|---|
| `boundary` | 165 / 165（100%） | 答案里的判断句 |
| `probe` | 162 / 164（99%） | 答案里的判断句 |
| `cloze` | 102 / 102（100%） | 包含被挖空术语的整句 |
| `recall` | 133 / 218（61%） | 部分答案是改写/要点拼接 |
| `apply` | 9 / 78（12%） | 框架名与 md 措辞不一致 |

## What Changes

范围为 `boundary` / `probe` / `cloze` 三类（本次不做 recall / apply）：

- **构建期写入文本锚点**：给可定位卡片加 `locate` 片段，并在 `readHref` 末尾追加 `@q<encodeURIComponent(片段)>`；片段 MUST 先在该单元 md（剥离 Markdown 标记后）校验命中，命中才写入。
- **阅读页定位与高亮**：`read.js` 解析 `@q`，在渲染后的正文里做空白无关的文本匹配，用 `<mark class="locate-hit">` 包住命中片段，居中滚动并短暂闪烁。
- **明确回退**：匹配不到时停在单元顶部并 toast 提示，不假装定位成功。
- 未生成 `locate` 的卡型保持原有 `#u01` 链接，行为不变。

## Non-Goals

- 不恢复 PDF 证据层，不依赖 `full_text.md`
- 不给 recall / apply 生成锚点（改为后续 change）
- 不改自检会话、评分、卡片 id

## Impact

- **改动文件**：`portal/build.mjs`（加载单元 md、生成 `locate`、拼 `readHref`）、`portal/src/scripts/read.js`（hash 解析与高亮）、`portal/src/styles/reader.css`（高亮样式）
- **产物**：`dist/data/review/*.json` 的 `boundary` / `probe` / `cloze` 卡新增 `locate` 字段；`readHref` 带 `@q`
- **体积**：locate 片段 ≤ 120 字，预计全书净增 < 40KB
