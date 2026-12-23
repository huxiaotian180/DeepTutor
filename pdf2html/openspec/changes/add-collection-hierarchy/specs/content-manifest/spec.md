# content-manifest Specification

## ADDED Requirements

### Requirement: 集合归属数据

`dist/data/manifest.json` MUST 包含一级集合数据：顶层 `collections[]`，且每本书带 `collectionId`。

#### Scenario: manifest 集合字段

- **WHEN** 构建完成
- **THEN** `collections[]` 每项包含 `id、title、eyebrow、subtitle、lede、thesis、tags、cover、order、books[]`
- **AND** `books[].collectionId` 取值为集合 id 或 `ungrouped`
- **AND** 集合按 `order` 升序、`id` 字典序稳定排序

#### Scenario: 二级计数

- **WHEN** 首页或集合页渲染一级卡片
- **THEN** 二级数量直接取该集合的 `books.length`
- **AND** 不额外请求任何数据文件

#### Scenario: 产物路径

- **WHEN** 构建集合页
- **THEN** 输出到 `dist/c/<id>/index.html`
- **AND** 一级封面输出到 `dist/assets/covers/collection-<id>.svg`；配置了 `cover` 时复制指定文件

#### Scenario: 配置错误

- **WHEN** 集合 JSON 解析失败、`id` 重复、slug 跨集合重复或引用不存在的 slug
- **THEN** 构建 MUST 失败并输出具体文件与冲突项
- **AND** MUST NOT 产出不完整的 manifest
