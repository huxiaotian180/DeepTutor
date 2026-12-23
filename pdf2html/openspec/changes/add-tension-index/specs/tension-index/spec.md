# tension-index Specification

## ADDED Requirements

### Requirement: 分歧文字只来自素材，构建不得改写

跨书分歧（`cross`）的 `question / tension / boundary / action` MUST 逐字取自 `portal/paths.json`。

书内对照（`within`）的 `explanation / source` MUST 逐字取自该书 `page.json.relationships[type === 'contrasts']`。

构建 MUST NOT 生成、拼接、改写或摘要任何一句分歧文本。

#### Scenario: 逐字一致
- **WHEN** 构建产出 `dist/data/tensions.json`
- **THEN** 任取一条 `cross` 条目，其 `tension` 与 `paths.json` 中对应 `conflict.tension` 完全一致（含标点）
- **AND** 任取一条 `within` 条目，其 `explanation` 与 `page.json` 中该关系的 `explanation` 完全一致

#### Scenario: 素材缺失不影响构建
- **WHEN** 某书无 `contrasts` 关系
- **THEN** 该书不产生 `within` 条目
- **AND** 构建不报错

### Requirement: 两侧引用必须可解析，失败即降级

`cross` 条目的 `a` / `b` MUST 按 `^(slug)/(unitId)：(text)$` 解析，且 `slug` 与 `unitId` MUST 同时存在于 `units.json`。

解析失败或引用不存在时 MUST 保留原文 `text`、将深链置为 `null`、并记录 warning；MUST NOT 用同名书或首个单元兜底。

`within` 条目的 `from` / `to` MUST 命中该书 `frameworks` / `glossary` / `decisionRules` 的 id，并按前缀取展示文案；未命中时 MUST 展示原始 id 并计数。

#### Scenario: 引用不存在的单元
- **WHEN** `conflict.a` 为 `the-crux-learning/u99`
- **THEN** 该侧 `href` 为 `null`，`text` 保留原串
- **AND** 卡片不渲染「读 A 章」出口
- **AND** 构建摘要的解析失败计数加一

#### Scenario: 书内端点解析
- **WHEN** 某 `contrasts` 关系的 `from` 为 `f-strategy-power-focus`
- **THEN** 该侧展示 `frameworks` 中该 id 的 `name` 与 `oneLine`
- **AND** 不展示原始 id

### Requirement: 两类分歧必须分区展示

页面 MUST 将 `cross` 与 `within` 分区渲染，且 MUST 满足：

- 主区标题 MUST 含「跨书分歧」
- 次区 MUST 含固定说明「同一本书内部的对照，不是两本书的分歧」
- 每条 `within` 卡片 MUST 带 `书内` 徽标
- 分区不得混排、`within` 不得计入跨书分歧数量

#### Scenario: 书内对照不被误读
- **WHEN** 用户浏览「书内对照」区
- **THEN** 每条卡片显示 `书内` 徽标与说明句
- **AND** 顶部计数只统计 18 条跨书分歧

#### Scenario: 同书分歧
- **WHEN** 某条 `cross` 的 A、B 两侧来自同一本书
- **THEN** 书对标签显示「同书」
- **AND** 不渲染成「两本书对立」的措辞

### Requirement: 双轴筛选且状态可分享

页面 MUST 支持按「书对」与「主题」筛选，筛选状态 MUST 写入 URL query 并 MUST 在首屏还原。

`pair` MUST 由两个 slug 排序后以 `|` 连接；主题 MUST 使用 `paths.json` 的 `cluster` 原值。

#### Scenario: 直达筛选
- **WHEN** 用户访问 `/tensions/?pair=good-strategy-bad-strategy-learning|the-crux-learning`
- **THEN** 只显示该书对的 6 条跨书分歧
- **AND** 筛选控件显示为选中态

#### Scenario: 空结果
- **WHEN** 筛选组合无匹配条目
- **THEN** 显示「该书对暂无策展分歧」的空状态
- **AND** 提供「清除筛选」按钮

### Requirement: 边界与对照说明必须默认可见

`cross` 卡片的 `boundary` 与 `within` 卡片的 `explanation` MUST 默认完整展示，MUST NOT 折叠、截断或放在「展开更多」之后。

#### Scenario: 无折叠控件
- **WHEN** 用户查看任意分歧卡片
- **THEN** 边界/对照说明直接可见
- **AND** 卡片内不存在仅用于展开该文本的控件

### Requirement: 出口与可选证据链

卡片 MUST 提供「走完整条路线」出口（`cross`）与「读该章」出口（两侧 `href` 非空时）。

若 `dist/data/evidence/<slug>.json` 存在，卡片 MAY 提供「看原文 Pxx」出口；不存在时 MUST NOT 渲染该出口（不得渲染 disabled 态）。

#### Scenario: 证据层未落地
- **WHEN** 门户尚未实现 `evidence-drilldown`
- **THEN** 分歧卡片不显示「看原文」
- **AND** 页面无 JS 异常

#### Scenario: 证据层可用
- **WHEN** 该书存在 evidence 文件
- **THEN** 点击「看原文 Pxx」打开证据抽屉并定位该页
- **AND** 不离开 `/tensions/`

### Requirement: 数据契约

`dist/data/tensions.json` MUST 为：

```jsonc
{
  "schemaVersion": "portal/tensions-v1",
  "counts": { "cross": 18, "within": 30, "pairs": 10 },
  "pairs": [{ "key": "a|b", "a": "…", "b": "…", "titles": ["…", "…"], "count": 6 }],
  "items": [
    {
      "id": "path:expand-or-focus",
      "kind": "cross",
      "cluster": "战略与取舍",
      "question": "…",
      "sides": [
        { "slug": "…", "unit": "u06", "text": "…", "bookTitle": "…", "href": "/book/…/read/#u06" },
        { "slug": "…", "unit": "u05", "text": "…", "bookTitle": "…", "href": "…" }
      ],
      "tension": "…",
      "boundary": "…",
      "action": "…",
      "pathId": "expand-or-focus",
      "pair": "a|b"
    },
    {
      "id": "rel:<slug>::<relId>",
      "kind": "within",
      "slug": "…",
      "bookTitle": "…",
      "sides": [{ "label": "…", "text": "…" }, { "label": "…", "text": "…" }],
      "explanation": "…",
      "source": "…",
      "pair": "<slug>|<slug>"
    }
  ]
}
```

`items[].id` MUST 全局唯一；`counts` MUST 与 `items` 实际数量一致。

#### Scenario: 计数自洽
- **WHEN** 构建完成
- **THEN** `counts.cross` 等于 `kind === 'cross'` 的条目数
- **AND** `counts.within` 等于 `kind === 'within'` 的条目数
