# chapters-to-portal-adapter Specification

## ADDED Requirements

### Requirement: 配置生成与修复拒绝污染字段

适配器 MUST 保证生成的配置不包含字面量 `undefined`、英文模板描述与转义残留；对已存在的配置 MUST 只修复判定为污染的字段，其余字段保持原值。

#### Scenario: 作者字段的多种写法
- **WHEN** `SKILL.md` 含 `**Author**: 理查德·鲁梅尔特`
- **THEN** 生成的 `meta.creator` 为「理查德·鲁梅尔特」
- **AND** 同时兼容 `**作者**：` 与 `**来源**：` 写法
- **AND** 三者都缺失时 `creator` 为空串而不是 `undefined`

#### Scenario: 英文 description 不进中文文案
- **WHEN** `SKILL.md` 的 description 为英文且含 `\"` 转义
- **THEN** 生成的配置中 `hero.lede`、`hero.thesis`、`methodology.problem`、`methodology.outcome` 均为空串
- **AND** `description` 原文不被截断写入任何中文展示字段

#### Scenario: 已有配置的污染字段不进产物
- **WHEN** `config/<slug>.json` 中 `creator` 为 `"undefined"`，而其他字段为人工精修的中文
- **THEN** 生成的 `page.json` 中 `meta.creator` 取 `SKILL.md` 中 `**Author**` 的真实作者
- **AND** 源配置文件逐字不变
- **AND** 英文模板的 `hero.lede` / `hero.thesis` / `methodology.*` 在产物中为空串
- **AND** 输出逐字段处理日志

#### Scenario: 修复后触发重适配
- **WHEN** 某本书的配置在本轮构建中被修复
- **THEN** 该包的 `page.json` 在同一次 `node build.mjs` 内重新生成
- **AND** 产物中出现净化后的字段值
