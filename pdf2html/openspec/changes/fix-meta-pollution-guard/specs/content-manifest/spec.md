# content-manifest Specification

## ADDED Requirements

### Requirement: 元数据净化与展示字段中文化

构建 MUST 在生成 `manifest.json` 与封面时净化每本书的元数据，污染值 MUST NOT 进入产物。以下值视为污染：

- 字符串 `undefined` / `null`
- 含 `\"` 转义残留
- 以 `…` 结尾
- 以 `Knowledge base from` 开头

#### Scenario: creator 为 undefined
- **WHEN** `page.json.meta.creator` 为字面量 `"undefined"`
- **THEN** `manifest.json` 中该字段为空串
- **AND** 封面 SVG 不包含作者行
- **AND** 构建摘要记入「已自动修复」

#### Scenario: 英文模板段落不进产物
- **WHEN** `hero.lede` 为以 `Knowledge base from` 开头的英文描述
- **THEN** `manifest.json.books[].lede` 为空串
- **AND** 门面页不渲染该段落
- **AND** 构建摘要记入「需人工补充」

#### Scenario: 枚举中文化
- **WHEN** `meta.sourceType` 为 `book`、`meta.learningDepth` 为 `systematic`
- **THEN** manifest 输出展示字段「书籍」「系统梳理」
- **AND** 原始枚举值仍保留在 manifest 中

#### Scenario: 缺失字段不留占位
- **WHEN** 某本书 `meta.creator` 为空
- **THEN** manifest 中不放 `"未知"` 之类的默认值
- **AND** 门面 meta 行跳过该段，不出现连续分隔符
