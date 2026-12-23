# review-cards Specification

## MODIFIED Requirements

### Requirement: 复习卡必须由素材机械派生

构建过程 MUST 从 `learnkb/unit-records/*.json` 与 `paths.json.conflict` 派生复习卡，MUST NOT 引入任何由模型或人工新写的问题/答案文本。

- 除 `tension` 外的卡型，`answer` MUST 能在对应 `unit-records/*.json` 中被原文检索到。
- `tension` 卡的 `answer` MUST 逐字等于 `paths.json` 某条 `conflict.tension` 或 `conflict.boundary` 字段。
- 派生过程只允许模板拼接、字段选取、术语遮罩、选项挑选四类操作。

#### Scenario: 答案可溯源
- **WHEN** 构建产出 `dist/data/review/<slug>.json`
- **THEN** 任意一张非 `tension` 卡的 `answer[]` 中每一项去掉编号与标点后，均可在该书的 `unit-records/*.json` 中检索到
- **AND** 任意一张 `tension` 卡的 `answer[]` 均可在 `paths.json` 的某条 `conflict` 中逐字检索到

#### Scenario: 无溯源字段的卡被丢弃
- **WHEN** 某个 claim 或 framework 缺少 `source` 字段
- **THEN** 不生成对应卡片
- **AND** `review-index.json` 的 `skipped.noSource` 计数加一

#### Scenario: 无 question-bank 时不阻塞
- **WHEN** 某书的 `question-bank.json` 为空（`detection: none`）
- **THEN** 构建仍正常产出该书复习卡，不依赖 `question-bank.json`

## ADDED Requirements

### Requirement: 分歧题（tension）

构建 MUST 从 `paths.json` 中 `conflict` 非空的路线派生成 `tension` 卡：

- 每条去重后的 `conflict` 产出 2 张卡：`gap` 与 `boundary`
- 卡片 `slug` / `unit` MUST 取 A 侧（`conflict.a`）的书籍与单元
- 双侧 `slug/unit` MUST 可解析且单元存在，否则 MUST NOT 出卡
- `answerKind` MUST 为 `curated`，`level` MUST 为 `迁移`
- 卡片 MUST 带 `related` 字段指向 B 侧单元
- MUST NOT 生成 `locate` / `quote` / `pages`

#### Scenario: 一个冲突出两张卡
- **WHEN** 某条路线 `conflict` 的两侧都可解析且单元存在
- **THEN** 生成 `-gap` 与 `-boundary` 两张 `tension` 卡
- **AND** 两张卡答案分别为 `conflict.tension` 与 `conflict.boundary` 原文

#### Scenario: 解析失败不报错
- **WHEN** 某条 `conflict.a` 无法解析出 `slug/unit`
- **THEN** 跳过该冲突，不生成卡片
- **AND** 构建继续，`skipped.noConflict` 计数加一

#### Scenario: 冲突去重
- **WHEN** 两条路线的 `conflict` 四个字段完全相同
- **THEN** 只生成一组卡片，挂到先出现的那条路线

#### Scenario: 不伪造原文定位
- **WHEN** 生成 `tension` 卡
- **THEN** 卡片 MUST NOT 含 `locate`、`quote`、`pages` 字段
- **AND** `readHref` 只带单元锚点，不带 `@q`

#### Scenario: 与其它卡型互不干扰
- **WHEN** 某单元同时有 claim / framework 内容与一条冲突的 A 侧
- **THEN** `tension` 卡不占用 `cloze` / `recall` / `apply` / `boundary` / `probe` 的数量上限
- **AND** 其它卡型的生成规则与数量不变
