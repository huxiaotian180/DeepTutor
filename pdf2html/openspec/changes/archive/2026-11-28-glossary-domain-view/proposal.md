# Proposal: 术语库按问题域浏览（glossary-domain-view）

## Why

术语库当前按「书 → 讲」分组。单本书时只有 14 个分组，尚可浏览；但分组是书内结构，跨书不可比——同一个「客户价值」可能在 A 书第 7 讲、B 书第 3 讲，新增书后分组数按 14 × N 线性增长，用户无法横向比较不同书的术语。

方法卡上已有稳定的 6 个问题域（`domain`），构建期可以把它传递给术语，不需要新增任何源数据。

## What Changes

- 构建期为每条术语派生 `domains[]`：优先取直接引用方法的域，其次取同讲方法的域；多域全部保留；无域落「待归类」
- `glossary.json` 增加 `byDomain` 轻量索引（域 → 术语引用），供页面按问题域分组
- 术语库页面增加视图切换：**按主题（默认）** / 按书
- 「按主题」视图的一级标题（问题域）可点击收起/展开，**默认全部收起**，与「全部展开 / 全部折叠」按钮联动
- 搜索命中、`?t=` 深链定位时自动展开对应问题域
- 跨书同名术语：名称与定义完全一致时合并为一张卡并标注「N 本书」，否则保留独立卡相邻展示
- 构建自检：无域术语、未知域、无域占比过高时输出告警，不阻断构建

## Impact

- 修改：`portal/build.mjs`（`buildGlossaryIndex`）、`portal/src/scripts/glossary.js`、`portal/src/styles/glossary.css`
- 数据：`dist/data/glossary.json` 增加字段，不改变既有字段语义
- 规范：`openspec/specs/glossary-library`、`openspec/specs/content-manifest`
- 不修改：`*.page.json`、`glossary.md`、`portal/topics.json`、`portal/tags.json`

## Non-Goals

- 不引入人工策展主题（`topics.json`）或语义聚类
- 不改术语的出处、反查方法与规则的口径
- 不改「按书」视图现有行为
