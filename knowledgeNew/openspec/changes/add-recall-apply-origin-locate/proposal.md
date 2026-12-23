# Add Recall / Apply Origin Locate

## Why

上一 change（`add-review-origin-locate`）只覆盖 boundary / probe / cloze。实测 recall / apply 的可定位率偏低，但用「整段命中 → 最长子串回退」可以显著补上：

| 卡型 | 整段命中 | 加最长子串回退 |
|---|---|---|
| `recall` | 131 / 218（60%） | **196 / 218（90%）** |
| `apply` | 12 / 78（15%） | **19 / 78（24%）** |
| `probe` | 163 / 164 | **164 / 164** |

同时，probe 剩下那 1 张（`he-ai-business-10-lectures::u07::probe::c-u07-1`）正是因为答案边缘措辞与 md 不完全一致才未命中，最长子串回退可直接补上：其答案中的「有人能替你送外卖，不代表你不需要手脚，只是手脚没往那儿用。」在 `u07.md` 中逐字存在。

## What Changes

- **recall 支持定位**：按答案条目依次尝试，整段命中优先，失败退到最长可命中子串（≥12 字）。
- **apply 支持定位**：按 `框架名 → when → oneLine` 优先级尝试，同样支持最长子串回退。
- **既有三类共享回退**：boundary / probe / cloze 也接入同一套最长子串回退，修复 probe 的 1 张漏覆盖。
- 阅读页 `read.js` 与样式**无需改动**：锚点仍走 `@q` 深链与现有高亮逻辑。

## Non-Goals

- apply 无法做到 100%：它的答案是框架化的行动建议，多数在单元 md 中不存在对应原文；没有就不写 `locate`，不编造锚点。
- 不做语义/模糊匹配，只做逐字子串匹配。
- 不改卡片 id、会话与评分。

## Impact

- **改动文件**：仅 `portal/build.mjs`
- **产物**：`recall` / `apply` 卡新增 `locate` 字段，`readHref` 追加 `@q`；已有三类数量不变
- **运行时**：零改动
