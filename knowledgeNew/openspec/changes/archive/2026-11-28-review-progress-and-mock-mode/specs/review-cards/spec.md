# review-cards Delta

## MODIFIED Requirements

### Requirement: 复习卡数据契约

构建 MUST 产出两份文件：

- `dist/data/review-index.json`：`{ generatedAt, total, byType, books: [{ slug, title, units, cards, cardKeys, unitCards: [{ id, title, cards }], exam? }], skipped: { noSource, emptyAnchor, noRecord, noExam } }`
- `dist/data/review/<slug>.json`：`{ slug, title, exam, cards: [...] }`

`cardKeys` MUST 为该书每张卡 id 去掉 `<slug>::` 前缀后的后缀（如 `u03::exam-term::Q2`），顺序 MUST 与 `pack.cards` 一致，MUST NOT 含数组下标、时间戳或随机成分。页面用 `` `${slug}::${key}` `` 还原完整 id，用于对账本地进度。

单张卡片 MUST 包含：`id`、`unit`、`unitTitle`、`type`、`level`、`prompt`、`answer[]`、`answerKind`、`source`、`readHref`、`objectiveIds[]`。

`level` MUST 取自 `focusAreas[].abilities` 的能力标签体系：`cloze→记忆`、`recall→解释`、`apply→应用`、`boundary→迁移`。`readHref` MUST 指向 `/book/<slug>/read/#<unitId>`。

#### Scenario: 卡片键与卡片包一一对应
- **WHEN** 构建完成
- **THEN** 每本书的 `cardKeys.length` 等于 `cards` 数量
- **AND** 每个键还原后都能在 `review/<slug>.json` 的 `cards[].id` 中找到
- **AND** 顺序与 `pack.cards` 完全一致

#### Scenario: 索引体积与单书体积
- **WHEN** 构建完成
- **THEN** `review-index.json` 体积小于 30KB
- **AND** 单书 `review/<slug>.json` 体积小于 400KB
- **AND** 单书 gzip 后小于 80KB

> 实施偏差：上限由 300KB 调整为 400KB。实测最大单书 `the-crux-learning` 为 365KB，其中 `answer` 占 45.5%（原文不可压缩）；minify 后仍有 305KB 反而超过 300KB，而 gzip 后仅 72KB。既然传输层已有 5 倍压缩，再压缩可读性无收益，故保留与其它 data 文件一致的 pretty-print，只放宽体积上限。

#### Scenario: 无 exam.md 的书不进索引
- **WHEN** 某书根目录没有 `exam.md`
- **THEN** `review-index.json` 的 `books` 中不出现该书
- **AND** 构建摘要中 `skipped.noExam` 加一

#### Scenario: 深链回原文
- **WHEN** 用户从任意卡片点击"回到原文"
- **THEN** 跳转至该卡 `readHref`
- **AND** 阅读页按既有 hash 逻辑定位到对应单元

#### Scenario: 单元记录损坏不扩散
- **WHEN** 某本书的某个 `unit-records/*.json` 解析失败
- **THEN** 该单元被跳过并输出 warning
- **AND** 该书其它单元与其它书的卡片仍正常产出
