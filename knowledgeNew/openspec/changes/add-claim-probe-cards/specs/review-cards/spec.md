# review-cards Specification

## RENAMED Requirements

- FROM: `### Requirement: 四种卡型`
- TO: `### Requirement: 五种卡型`

## MODIFIED Requirements

### Requirement: 五种卡型

构建过程 MUST 只生成以下五种卡型，每种卡型 MUST 绑定固定来源字段与固定问题模板：

| 卡型 | 来源 | 问题模板 | 答案 |
|---|---|---|---|
| `cloze` | `claims[].text` × 本书 `glossary` | claim 原文中被挖空的术语位置显示 `____`；提示数量 MUST 等于实际空位数 | 被挖空的术语 + `definition` |
| `recall` | `unit.core.text` / 顶层 `frameworks` / `glossary` / `sections.*` / `unit.takeaways[].text` / `unit.conclusions[].summary.text` | 按段位取固定问法（见 `fix-review-card-quality`） | 该段全部条目原文 |
| `apply` | `frameworks[]`（`when` 非空） | "当〈when 原文〉时，应该用什么框架、怎么下手？" | `name` + `oneLine` |
| `boundary` | `claims[kind === 'limitation']` | 能切出主语时用「作者为什么认为「{主语}」要避免？」；否则回退到 3 组轮换问法 | 判断子句原文（回退时为 claim 原文） |
| `probe` | `claims[kind ∈ {definition, conclusion}]` 且 `text` 可切分 | 定义：`关于「{主语}」，作者给出的判断是什么？`；结论：`关于「{主语}」，作者得出了什么结论？` | 判断子句原文 |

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

## ADDED Requirements

### Requirement: 定向命题卡按「主语：判断」机械拆解

`probe` 与定向化的 `boundary` MUST 只做字符串切分与模板拼接，MUST NOT 改写原文。

切分规则：

```js
const PROBE_SPLIT = /^([^：:。！？；]{2,24})[：:](.{4,})$/;
```

主语 MUST 为 2–24 字且不含句末标点；判断子句 MUST ≥ 4 字；切不出时 MUST NOT 生成 `probe` 卡。

#### Scenario: 命题可溯源
- **WHEN** 生成 `probe` 卡
- **THEN** `prompt` 中的主语与 `answer[]` 均为该 claim `text` 的子串
- **AND** `answer[]` 不含模型或人工新写文本

#### Scenario: 与术语填空不重复
- **WHEN** 某条 claim 已生成 `cloze` 卡
- **THEN** 同一 claim MUST NOT 再生成 `probe` 卡
- **AND** 同一单元 `probe` 卡数量不超过 3 张

#### Scenario: 边界卡定向化与回退
- **WHEN** 生成 `boundary` 卡
- **THEN** 若 claim 可切分，`prompt` 为「作者为什么认为「{主语}」要避免？」且 `answer` 只含判断子句
- **AND** 若 claim 不可切分，回退到既有轮换问法，`answer` 为 claim 原文

#### Scenario: 卡片 id 稳定
- **WHEN** 连续两次构建且素材未变
- **THEN** `probe` 卡的 `id` 为 `<slug>::<unitId>::probe::<claimId>`，两次序列完全一致
