# cross-book-topics Specification

## ADDED Requirements

### Requirement: 主题只能引用当前书库

跨书主题的 `books[]`、`cells[]` 与全部展示文案 MUST 只引用当前书库中的书；引用库外书目时构建 MUST 失败。

#### Scenario: 结构字段指向已下架的书
- **WHEN** `topics.json` 的某主题 `books[]` 或 `cells[]` 含当前书库不存在的 slug
- **THEN** `node portal/build.mjs` 以非零状态退出
- **AND** 报错信息指出主题 id 与字段

#### Scenario: 正文提到已下架的书
- **WHEN** 某主题的 `verdict`、`consensus`、`divergence`、`complement` 或 `cells` 文案包含 `_retiredBooks` 中的书名
- **THEN** 构建失败并输出 `主题.字段 提到已下架书目「书名」`

#### Scenario: 正文引用库外书名
- **WHEN** 文案出现《书名》，且该书名不在当前书库
- **THEN** 构建失败并输出该 topic 与字段

#### Scenario: 当前书库内引用不受影响
- **WHEN** 文案只提到当前书库的书名或其 `books[].label` 简称
- **THEN** 构建通过
- **AND** 主题页正常渲染证据格与段落引用
