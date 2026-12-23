# content-manifest Specification

## ADDED Requirements

### Requirement: 术语索引与反查数据
构建脚本 MUST 聚合所有书 `page.json` 的 `glossary`，结合方法卡与决策规则生成 `dist/data/glossary.json`，供术语库页一次请求渲染。

#### Scenario: 数据结构
- **WHEN** 构建完成
- **THEN** `glossary.json.byBook[]` 每本书包含 `slug`、`bookTitle`、`units[]` 与 `terms[]`
- **AND** 每个术语包含 `id / term / definition / source / units[] / methods[] / rules[]`
- **AND** `methods[]` 每条含 `book / methodId / family / title / domain / unitId / relation: "direct"|"unit"`
- **AND** `rules[]` 每条含 `book / ruleId / when / do / because / relation: "method"|"unit"`

#### Scenario: 反查来源
- **WHEN** 生成术语的 `methods[]`
- **THEN** `relation: "direct"` 只来自方法卡 `links.terms` 命中该术语 id 的方法
- **AND** `relation: "unit"` 只来自 `unit` 属于术语 `units[]` 且未被 direct 收录的方法
- **AND** 同一 `methodId` 在一条术语下只出现一次

#### Scenario: 规则去重
- **WHEN** 同一规则既被关联方法引用，又属于术语所在单元
- **THEN** 只保留 `relation: "method"` 的一条
- **AND** 规则按 `ruleId` 排序

#### Scenario: 引用完整性
- **WHEN** 术语引用了某个方法或规则
- **THEN** 该 id MUST 能在 `methods.json` / `rules.json` 中找到
- **AND** 找不到时构建只告警并丢弃该引用，不得输出悬空条目

#### Scenario: 顺序稳定
- **WHEN** 源数据不变，连续构建两次
- **THEN** `glossary.json` 的书序、讲序、术语序、方法与规则序完全一致
- **AND** 不新增独立时间戳，复用统一 `BUILD_TIME`
