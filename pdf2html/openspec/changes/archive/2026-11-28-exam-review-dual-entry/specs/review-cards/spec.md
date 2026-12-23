# review-cards Delta

## MODIFIED Requirements

### Requirement: 复习卡必须由素材机械派生

构建过程 MUST 从 `learnkb/unit-records/*.json` 派生**非试卷类**复习卡，MUST NOT 引入任何由模型或人工新写的问题/答案文本。

每张非试卷卡的 `answer` MUST 能在对应 `unit-records/*.json` 中被原文检索到；派生过程只允许做模板拼接、字段选取、术语遮罩三类操作。

`exam-term`、`exam-short`、`exam-essay` 三类试卷卡由 `exam-review` 规格约束：来源为书根 `exam.md`，答案是要点转述，MUST NOT 套用本条的「unit-records 派生」与「逐字可检索」要求。

#### Scenario: 试卷卡不适用逐字溯源
- **WHEN** 构建产出 `exam-term / exam-short / exam-essay` 卡片
- **THEN** 不校验其 `answer[]` 能否在 `unit-records/*.json` 中逐字检索
- **AND** 卡片标注为参考答案，不进入 `skipped.noSource`
- **AND** 其余卡型仍按原规则校验与丢弃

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
