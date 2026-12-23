# Add Tension Probe

> **依赖**：`gate-and-choice-cards` MUST 先落地（卡型枚举升级为五种、选择题交互可用）。本 change 在其之上新增第六种卡型 `tension`。

## Why

自检层现有 673 张卡（`gate-and-choice-cards` 落地后）全部来自**单本书内部**：补原文、复述、应用、边界、辨析。没有任何一张题在问「**两本书在这里打架，你信谁**」。

而这类素材已经存在且是人工策展的：`dist/data/paths.json` 的 16 条路线中，15 条带 `conflict` 字段（去重后 15 条），结构统一为：

```json
{
  "a": "rumelt-good-strategy-bad-strategy/u06：战略=诊断之后的取舍，扩品类是取舍的产物而不是增长手段",
  "b": "operating-logic-customer-value/u09：生意成立＝客户共识＋模式成立＋价值成立，与业务新旧无关",
  "tension": "一个把取舍当作战略动作本身，一个把取舍落到稀缺性判据上",
  "boundary": "没做过诊断的聚焦是赌博；诊断完却不敢砍，等于没有战略"
}
```

实测：15 条唯一冲突中 **14 条**的 `a` / `b` 可解析出 `slug/unit` 且单元存在。这批内容目前只在 `/paths/<id>/` 页面底部出现，从不进入自检。

**这是唯一能补上「理解级题目」的现成素材**——不用模型写题，也不用新造文本。

## What Changes

- **新增第六种卡型 `tension`（分歧题）**：从 `paths.json` 的 `conflict` 派生，每个冲突出两张卡：
  - `gap`：这两条主张的分歧点是什么？答案 = `tension`
  - `boundary`：什么条件下该信哪一边？答案 = `boundary`
- **挂到 A 侧单元下**：`slug = a.slug`、`unit = a.unit`，在复习 A 书该单元时自然遇到；卡片同时展示 B 侧书名与可跳转链接。
- **答案逐字取自 `conflict` 字段**：不新增、不改写、不合并语义。
- 预计新增 **28 张**（14 冲突 × 2 问法），总量 673 → **701**。

## Non-Goals

- 不自动生成新冲突、不判断「谁对谁错」、不给分歧打分
- 不改 `paths.json` 与 `unit-records` 任何文字
- 不把 `tension` 做成选择题（答案是多句策展说明，不适合 4 选 1）
- 不做跨书两两全量组合（只消费已策展的 `conflict`）

## Impact

- **改动文件**：`portal/build.mjs`（新增 `buildTensionCards()` 与 `tension` 卡型）、`portal/src/scripts/review.js`（类型标签、双侧来源展示）、`portal/src/styles/review.css`（徽标色）
- **产物**：`dist/data/review/*.json` 新增 `tension` 卡；`review-index.json` 数量更新
- **数据契约**：卡片新增可选字段 `related: { slug, title, href }` 指向 B 侧单元
- **体积**：+28 张，预计净增 < 10KB
- **不改动**：`paths.json`、复习进度键、间隔重复规则、评分交互
