# content-manifest Specification

## ADDED Requirements

### Requirement: 术语问题域索引
构建脚本 MUST 从术语的关联方法推导问题域，并在 `dist/data/glossary.json` 中输出可供「按主题」视图直接使用的索引，不新增人工维护的源数据。

#### Scenario: 域推导优先级
- **WHEN** 构建脚本处理一条术语
- **THEN** 收集 `links.terms` 命中该术语的方法的 `domain`
- **AND** 同时收集所属单元（`units[]`）内其它方法的 `domain`，补充直接方法没覆盖的域
- **AND** 两者都没有域时归入 `待归类`

#### Scenario: 多域保留
- **WHEN** 一条术语关联的方法分属多个问题域
- **THEN** `domains[]` 保留全部域，保留顺序按 `domainOrder`
- **AND** 不以任意规则只取一个主域

#### Scenario: 索引结构
- **WHEN** 构建完成
- **THEN** `glossary.json` 顶层包含 `domainOrder[]` 与 `byDomain[]`
- **AND** `byDomain[]` 每项含 `name`、`termCount`、`terms[]`
- **AND** `terms[]` 只含 `{book, termId}` 引用，不复制术语正文
- **AND** 每条术语含 `domains[]`

#### Scenario: 顺序稳定
- **WHEN** 源数据不变，连续构建两次
- **THEN** `domainOrder`、`byDomain` 的域顺序与域内条目顺序完全一致
- **AND** 不引入独立时间戳，复用统一 `BUILD_TIME`

#### Scenario: 构建自检
- **WHEN** 存在无域术语、未知问题域，或无域术语占比超过 20%
- **THEN** 构建输出对应 warning
- **AND** 不阻断构建，不产生悬空域引用
