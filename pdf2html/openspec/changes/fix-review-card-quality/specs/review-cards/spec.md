# review-cards Specification

## MODIFIED Requirements

### Requirement: 四种卡型

构建过程 MUST 只生成以下四种卡型，每种卡型 MUST 绑定固定来源字段与固定问题模板：

| 卡型 | 来源 | 问题模板 | 答案 |
|---|---|---|---|
| `cloze` | `claims[].text` × 本书 `glossary` | claim 原文中被挖空的术语位置显示 `____`；提示数量 MUST 等于实际空位数 | 被挖空的术语 + `definition` |
| `recall` | `unit.core.text` / 顶层 `frameworks` / `glossary` / `sections.*` / `unit.takeaways[].text` / `unit.conclusions[].summary.text` | 按段位取固定问法（见「复述卡提示按段位分化」），MUST NOT 统一使用「本章的〈段名〉说了什么」 | 该段全部条目原文 |
| `apply` | `frameworks[]`（`when` 非空） | "当〈when 原文〉时，应该用什么框架、怎么下手？" | `name` + `oneLine` |
| `boundary` | `claims[kind === 'limitation']` | 3 组语义匹配问法按单元内序号轮换（错误做法 / 反面案例 / 失效场景），同一单元 MUST NOT 出现重复提示 | claim 原文 |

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

### Requirement: 术语遮罩不产生错位空

`cloze` 卡的术语选取与遮罩 MUST 保证「提示宣称的术语数 = 正文 `____` 数 = `answer` 项数」。

#### Scenario: 嵌套术语只取外层
- **WHEN** 本书术语同时存在「商业空间」与「商业」，且 claim 原文只包含「商业空间」
- **THEN** 只选中「商业空间」，跳过被其包含的「商业」
- **AND** 正文只出现 1 个 `____`，提示为「挖空 1 个术语」

#### Scenario: 重复出现只遮首处
- **WHEN** 某术语在 claim 原文中出现多次
- **THEN** 只遮第一处
- **AND** 提示中的数量与实际空位数一致

### Requirement: 复述卡提示按段位分化

`recall` 卡的提示 MUST 按段位使用固定问法，不得统一为「本章的〈段名〉说了什么」：

| 段位 | 提示 |
|---|---|
| `core` | 本讲的核心论点是什么？先自己讲一遍，再对照答案补漏。 |
| `frameworks` | 本讲给了哪些可复用框架？说出名字和各自解决什么问题。 |
| `glossary` | 本讲的关键术语分别是什么意思？ |
| `mentalModels` | 本讲提出了哪些心智模型？它们帮你从什么角度看问题？ |
| `antiPatterns` | 本讲列了哪些反例或错误做法？它们错在哪？ |
| `workedExamples` | 本讲讲过哪些案例？它们各自说明了什么？ |
| `connections` | 本讲把这些概念和哪些别的概念连了起来？ |
| `takeaways` | 本讲要求你照做的行动要点有哪些？ |
| `conclusions` | 本讲的结论展开说了什么？ |

#### Scenario: 同一本书内复述提示不再完全重复
- **WHEN** 构建产出某书 `review/<slug>.json`
- **THEN** 不同段位的 `recall` 卡提示逐字不同
- **AND** 任一 `recall` 卡的 `answer` 仍为该段全部条目原文
