# review-session Specification

## ADDED Requirements

### Requirement: 分歧题双侧来源展示

当卡片带 `related` 字段时，会话 MUST 在出处行展示另一侧书目，并提供跳转。

- MUST 展示 `related.title` 与指向 `related.href` 的链接。
- MUST 保持既有「看答案 → 三档评分」交互不变。
- 题面含两条长主张时，移动端 MUST NOT 产生横向滚动。

#### Scenario: 两侧都可回原文
- **WHEN** 用户展开一张 `tension` 卡的答案
- **THEN** 出处区显示 `source` 与「回到原文（A 书）」链接
- **AND** 同时显示「另一侧：〈B 书名〉 →」链接指向 `related.href`

#### Scenario: 无 related 的卡不受影响
- **WHEN** 卡片没有 `related` 字段
- **THEN** 出处行不出现「另一侧」链接
- **AND** 其它渲染与评分行为不变

#### Scenario: 长题面移动端不溢出
- **WHEN** 视口宽度为 375px 且题面含两条 40 字主张
- **THEN** 卡片内文本正常换行
- **AND** 页面无横向滚动
