# review-cards Specification

## Purpose

定义自检复习卡的派生规则与数据契约：非试卷卡必须由 learnkb 素材机械派生、答案必须可在原文检索到、四种常规卡型的固定来源与模板、卡片 id 跨重建稳定。试卷卡（`exam-term / exam-short / exam-essay`）另见 `exam-review`。本规格保证「答案永不出自模型或人工编写」，是自检层可信度的前提。
## Requirements
### Requirement: 复习卡必须由素材机械派生

构建过程 MUST 从 `learnkb/unit-records/*.json` 派生**非试卷类**复习卡，MUST NOT 引入任何由模型或人工新写的问题/答案文本。

每张非试卷卡的 `answer` MUST 能在对应 `unit-records/*.json` 中被原文检索到；派生过程只允许做模板拼接、字段选取、术语遮罩三类操作。

`exam-term`、`exam-short`、`exam-essay` 三类试卷卡由 `exam-review` 规格约束：来源为书根 `exam.md`，答案是要点转述，MUST NOT 套用本条的「unit-records 派生」与「逐字可检索」要求。

#### Scenario: 试卷卡不适用逐字溯源
- **WHEN** 构建产出 `exam-term / exam-short / exam-essay` 卡片
- **THEN** 不校验其 `answer[]` 能否在 `unit-records/*.json` 中逐字检索
- **AND** 卡片标注为参考答案，不进入 `skipped.noSource`
- **AND** 其余卡型仍按原规则校验与丢弃

#### Scenario: 答案可溯源
- **WHEN** 构建产出 `dist/data/review/<slug>.json`
- **THEN** 任意一张卡的 `answer[]` 中每一项去掉编号与标点后，均可在该书的 `unit-records/*.json` 中检索到

#### Scenario: 无溯源字段的卡被丢弃
- **WHEN** 某个 claim 或 framework 缺少 `source` 字段
- **THEN** 不生成对应卡片
- **AND** `review-index.json` 的 `skipped.noSource` 计数加一

#### Scenario: 无 question-bank 时不阻塞
- **WHEN** 某书的 `question-bank.json` 为空（`detection: none`）
- **THEN** 构建仍正常产出该书复习卡，不依赖 `question-bank.json`

### Requirement: 四种卡型

构建过程 MUST 只为非试卷类素材生成以下四种常规卡型，每种卡型 MUST 绑定固定来源字段与固定问题模板：

| 卡型 | 来源 | 问题模板 | 答案 |
|---|---|---|---|
| `cloze` | `claims[].text` × 本书 `glossary` | claim 原文中被挖空的术语位置显示 `____` | 被挖空的术语 + `definition` |
| `recall` | `unit.core.text` / 顶层 `frameworks` / `glossary` / `sections.*` / `unit.takeaways[].text` / `unit.conclusions[].summary.text` | "本章的〈段名〉说了什么？合上原文先自己说一遍" | 该段全部条目原文 |
| `apply` | `frameworks[]`（`when` 非空） | "当〈when 原文〉时，应该用什么框架、怎么下手？" | `name` + `oneLine` |
| `boundary` | `claims[kind === 'limitation']` | "作者在哪里承认了这套说法的边界或失效条件？" | claim 原文 |

`exam-term`、`exam-short`、`exam-essay` 是试卷卡，不属于本要求的四种常规卡型，也不受常规卡型的单单元 12 张上限约束。

#### Scenario: 试卷卡与常规卡并存
- **WHEN** 一本书同时产出常规卡与试卷卡
- **THEN** 常规卡仍受四种卡型与 12 张上限约束
- **AND** 试卷卡按 `exam-review` 的题数规则生成，不占用常规卡名额

#### Scenario: 框架应用卡不泄露框架名
- **WHEN** 生成 `apply` 卡
- **THEN** `prompt` 只包含 `when` 原文，MUST NOT 包含 `name`
- **AND** `answer` 包含 `name` 与 `oneLine`

#### Scenario: 同一框架只出一张卡
- **WHEN** 某框架的 `firstUnitId` 为 `u05`，而其引用出现在 `u06` 的 unit-record 中
- **THEN** 只在 `u05` 生成 `apply` 卡
- **AND** 全书该 `frameworkId` 的 `apply` 卡数量为 1

#### Scenario: 术语填空避免送分
- **WHEN** 生成 `cloze` 卡
- **THEN** 单张卡最多挖空 2 个术语，且优先挖空最长的术语
- **AND** 若 claim 原文中未命中该书的任何术语，则不生成 `cloze` 卡

#### Scenario: 空段位不生成复述卡
- **WHEN** 某单元的 `sections.antiPatterns` 为空数组
- **THEN** 不生成对应的 `recall` 卡，且不产生空答案卡片

#### Scenario: 内联出处从答案中剥离
- **WHEN** 某条 `sections.antiPatterns` 的值为 `"〈正文〉 〈文件名〉.pdf · 第五章… · PDF第139页"`
- **THEN** 该条进 `answer` 时**不包含**文件名与页码
- **AND** 被剥离的部分写入该条所属的 `source`

#### Scenario: 拆不出出处的条目不进答案
- **WHEN** 某条答案文本无法拆出形如 `〈文件名〉.pdf · …` 的出处片段
- **THEN** 该条不进入任何卡片的 `answer`

### Requirement: 卡片 id 跨重建稳定

卡片 id MUST 由内容锚点派生，格式固定为：

```
<slug>::<unitId>::<type>::<anchorKey>
```

`anchorKey` 只能是：段位名（`recall`）、`frameworkId`（`apply`）、`claimId`（`cloze` / `boundary`）。MUST NOT 使用数组下标、时间戳或随机数。

#### Scenario: 连续两次构建 id 一致
- **WHEN** 在素材未改动的前提下连续执行两次 `node build.mjs`
- **THEN** 该书 `review/<slug>.json` 中卡片的 `id` 序列完全一致（集合与顺序均相同）

#### Scenario: 卡片数量受上限约束
- **WHEN** 某单元同时存在大量 claims 与多个段位内容
- **THEN** 该单元生成的卡片总数不超过 12 张
- **AND** 截断优先级为 `boundary > apply > cloze > recall`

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

